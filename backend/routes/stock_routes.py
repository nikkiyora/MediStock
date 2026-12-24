
"""
MediStock - Stock Management & Transaction Audit Routes
File: backend/routes/stock_routes.py
Purpose: Updates medicine quantities via Stock-In / Stock-Out transactions,
         logs every movement to DynamoDB, and refreshes alerts.
"""

from datetime import datetime, timezone

from boto3.dynamodb.conditions import Key
from botocore.exceptions import ClientError
from flask import Blueprint, g, jsonify, request

from database import medicines_table, stock_transactions_table
from utils.auth import login_required
from utils.notifications import sync_alerts_for_medicine
from utils.validators import generate_id, serialize_medicine

stock_bp = Blueprint("stock", __name__, url_prefix="/api/stock")


def _serialize_transaction(doc: dict) -> dict:
    """Return a JSON-safe stock transaction record."""
    return {
        "transaction_id": doc.get("transaction_id"),
        "medicine_id": doc.get("medicine_id"),
        "medicine_name": doc.get("medicine_name"),
        "transaction_type": doc.get("transaction_type"),
        "quantity": int(doc.get("quantity", 0)),
        "notes": doc.get("notes", ""),
        "user_id": doc.get("user_id"),
        "user_name": doc.get("user_name"),
        "date": doc.get("date") or doc.get("Date"),
    }


def _get_all_transactions():
    """Retrieve all transactions, handling DynamoDB pagination."""
    items = []
    response = stock_transactions_table.scan()
    items.extend(response.get("Items", []))

    while "LastEvaluatedKey" in response:
        response = stock_transactions_table.scan(
            ExclusiveStartKey=response["LastEvaluatedKey"]
        )
        items.extend(response.get("Items", []))

    return items


@stock_bp.route("/update", methods=["POST"])
@login_required
def update_stock():
    """Perform a Stock-In or Stock-Out quantity update."""
    data = request.get_json(silent=True) or {}

    medicine_id = str(data.get("medicine_id", "")).strip()
    transaction_type = str(data.get("transaction_type", "")).strip().lower()
    notes = str(data.get("notes", "")).strip()

    if not medicine_id:
        return jsonify({"error": "Medicine ID is required."}), 400

    if transaction_type not in {"stock_in", "stock_out"}:
        return jsonify({
            "error": "Transaction type must be 'stock_in' or 'stock_out'."
        }), 400

    try:
        quantity = int(data.get("quantity"))

        if quantity <= 0:
            raise ValueError()

    except (TypeError, ValueError):
        return jsonify({
            "error": "Quantity must be a positive whole number."
        }), 400

    # Find medicine using its DynamoDB primary key.
    response = medicines_table.get_item(
        Key={"MedicineID": medicine_id}
    )

    med = response.get("Item")

    if not med:
        return jsonify({"error": "Medicine not found."}), 404

    # Update stock atomically.
    try:
        if transaction_type == "stock_in":
            update_response = medicines_table.update_item(
                Key={"MedicineID": medicine_id},
                UpdateExpression="SET #q = #q + :qty",
                ExpressionAttributeNames={"#q": "quantity"},
                ExpressionAttributeValues={":qty": quantity},
                ReturnValues="ALL_NEW",
            )

        else:
            update_response = medicines_table.update_item(
                Key={"MedicineID": medicine_id},
                UpdateExpression="SET #q = #q - :qty",
                ConditionExpression="#q >= :qty",
                ExpressionAttributeNames={"#q": "quantity"},
                ExpressionAttributeValues={":qty": quantity},
                ReturnValues="ALL_NEW",
            )

    except ClientError as exc:
        error_code = exc.response.get("Error", {}).get("Code")

        if (
            error_code == "ConditionalCheckFailedException"
            and transaction_type == "stock_out"
        ):
            available = int(med.get("quantity", 0))

            return jsonify({
                "error": (
                    f"Insufficient stock. Only {available} units available."
                )
            }), 400

        raise

    updated_med = update_response["Attributes"]

    # Generate one timestamp for both DynamoDB date attributes.
    now = datetime.now(timezone.utc).isoformat()

    # Create stock transaction record.
    transaction_id = generate_id("TXN")

    tx_doc = {
        "TransactionID": transaction_id,
        "MedicineID": medicine_id,
        "transaction_id": transaction_id,
        "medicine_id": medicine_id,
        "medicine_name": updated_med.get("name", medicine_id),
        "transaction_type": transaction_type,
        "quantity": quantity,
        "notes": notes,
        "user_id": g.current_user["user_id"],
        "user_name": g.current_user["name"],
        "date": now,
        "Date": now,
    }

    stock_transactions_table.put_item(
        Item=tx_doc,
        ConditionExpression="attribute_not_exists(TransactionID)",
    )

    # Refresh low-stock and out-of-stock notifications.
    sync_alerts_for_medicine(updated_med)

    return jsonify({
        "message": "Stock updated successfully.",
        "medicine": serialize_medicine(updated_med),
        "transaction": _serialize_transaction(tx_doc),
    }), 200


@stock_bp.route("/transactions", methods=["GET"])
@login_required
def list_transactions():
    """Return stock transaction history (newest first)."""

    medicine_id = request.args.get("medicine_id", "").strip()

    if medicine_id:
        # Query using MedicineDateIndex.
        response = stock_transactions_table.query(
            IndexName="MedicineDateIndex",
            KeyConditionExpression=Key("MedicineID").eq(medicine_id),
            ScanIndexForward=False,
        )

        docs = response.get("Items", [])

        # Handle DynamoDB pagination.
        while "LastEvaluatedKey" in response:
            response = stock_transactions_table.query(
                IndexName="MedicineDateIndex",
                KeyConditionExpression=Key("MedicineID").eq(medicine_id),
                ScanIndexForward=False,
                ExclusiveStartKey=response["LastEvaluatedKey"],
            )

            docs.extend(response.get("Items", []))

    else:
        docs = _get_all_transactions()

    # Sort by timestamp, newest first.
    docs.sort(
        key=lambda item: item.get("Date") or item.get("date") or "",
        reverse=True,
    )

    transactions = [
        _serialize_transaction(doc)
        for doc in docs[:200]
    ]

    return jsonify({
        "transactions": transactions,
        "count": len(transactions),
    }), 200
