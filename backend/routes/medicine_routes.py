
"""
MediStock - Medicine CRUD REST API Routes
File: backend/routes/medicine_routes.py
Purpose: Create, read, search/filter, update, and admin-only delete
         endpoints for medicine records stored in DynamoDB.
"""

import re
from datetime import datetime, timezone

from boto3.dynamodb.conditions import Key
from botocore.exceptions import ClientError
from flask import Blueprint, jsonify, request

from database import medicines_table, notifications_table
from utils.auth import admin_required, login_required
from utils.notifications import sync_alerts_for_medicine
from utils.validators import (
    generate_id,
    serialize_medicine,
    validate_medicine_payload,
)

medicines_bp = Blueprint("medicines", __name__, url_prefix="/api/medicines")


def _scan_all_medicines():
    """Retrieve all medicine records, handling DynamoDB pagination."""
    items = []
    response = medicines_table.scan()
    items.extend(response.get("Items", []))

    while "LastEvaluatedKey" in response:
        response = medicines_table.scan(
            ExclusiveStartKey=response["LastEvaluatedKey"]
        )
        items.extend(response.get("Items", []))

    return items


def _get_medicine(medicine_id: str):
    """Fetch one medicine using its DynamoDB primary key."""
    response = medicines_table.get_item(
        Key={"MedicineID": medicine_id}
    )
    return response.get("Item")


def _clear_medicine_notifications(medicine_id: str):
    """Delete all notifications belonging to a medicine."""
    response = notifications_table.query(
        IndexName="MedicineTypeIndex",
        KeyConditionExpression=Key("MedicineID").eq(medicine_id),
    )

    alerts = response.get("Items", [])

    while "LastEvaluatedKey" in response:
        response = notifications_table.query(
            IndexName="MedicineTypeIndex",
            KeyConditionExpression=Key("MedicineID").eq(medicine_id),
            ExclusiveStartKey=response["LastEvaluatedKey"],
        )
        alerts.extend(response.get("Items", []))

    for alert in alerts:
        notifications_table.delete_item(
            Key={"NotificationID": alert["NotificationID"]}
        )


@medicines_bp.route("", methods=["GET"])
@login_required
def list_medicines():
    """List medicines with optional search, category, and status filters."""
    search = request.args.get("search", "").strip()
    category = request.args.get("category", "").strip()
    status_filter = request.args.get("status", "").strip().lower()

    docs = _scan_all_medicines()

    results = []

    for doc in docs:
        if category and doc.get("category", "").lower() != category.lower():
            continue

        if search:
            searchable_fields = [
                doc.get("medicine_id", ""),
                doc.get("name", ""),
                doc.get("batch_number", ""),
                doc.get("manufacturer", ""),
                doc.get("supplier", ""),
            ]

            if not any(
                re.search(re.escape(search), str(value), re.IGNORECASE)
                for value in searchable_fields
            ):
                continue

        med = serialize_medicine(doc)

        if status_filter == "low_stock":
            if med["quantity"] > med["min_stock_level"]:
                continue

        elif status_filter == "expired":
            if med["expiry_status"] != "expired":
                continue

        elif status_filter == "expiring_soon":
            if med["expiry_status"] != "expiring_soon":
                continue

        results.append(med)

    results.sort(
        key=lambda item: item.get("date_added", ""),
        reverse=True,
    )

    return jsonify({
        "medicines": results,
        "count": len(results),
    }), 200


@medicines_bp.route("/<medicine_id>", methods=["GET"])
@login_required
def get_medicine(medicine_id: str):
    """Fetch a single medicine record by its Medicine ID."""
    doc = _get_medicine(medicine_id)

    if not doc:
        return jsonify({"error": "Medicine not found."}), 404

    return jsonify({"medicine": serialize_medicine(doc)}), 200


@medicines_bp.route("", methods=["POST"])
@login_required
def create_medicine():
    """Add a medicine and automatically synchronize its alerts."""
    data = request.get_json(silent=True)
    cleaned, error = validate_medicine_payload(data)

    if error:
        return jsonify({"error": error}), 400

    medicine_id = generate_id("MED")

    med_doc = {
        "MedicineID": medicine_id,
        "medicine_id": medicine_id,
        **cleaned,
        "date_added": datetime.now(timezone.utc).isoformat(),
    }

    try:
        medicines_table.put_item(
            Item=med_doc,
            ConditionExpression="attribute_not_exists(MedicineID)",
        )
    except ClientError as exc:
        if exc.response["Error"]["Code"] == "ConditionalCheckFailedException":
            return jsonify({"error": "Medicine ID already exists."}), 409
        raise

    sync_alerts_for_medicine(med_doc)

    return jsonify({
        "message": "Medicine added successfully.",
        "medicine": serialize_medicine(med_doc),
    }), 201


@medicines_bp.route("/<medicine_id>", methods=["PUT"])
@login_required
def update_medicine(medicine_id: str):
    """Update a medicine and refresh its alerts."""
    existing = _get_medicine(medicine_id)

    if not existing:
        return jsonify({"error": "Medicine not found."}), 404

    data = request.get_json(silent=True)
    cleaned, error = validate_medicine_payload(data)

    if error:
        return jsonify({"error": error}), 400

    expression_names = {}
    expression_values = {}
    update_parts = []

    for index, (field, value) in enumerate(cleaned.items()):
        name_key = f"#field{index}"
        value_key = f":value{index}"

        expression_names[name_key] = field
        expression_values[value_key] = value

        update_parts.append(f"{name_key} = {value_key}")

    medicines_table.update_item(
        Key={"MedicineID": medicine_id},
        UpdateExpression="SET " + ", ".join(update_parts),
        ExpressionAttributeNames=expression_names,
        ExpressionAttributeValues=expression_values,
    )

    updated = _get_medicine(medicine_id)
    sync_alerts_for_medicine(updated)

    return jsonify({
        "message": "Medicine updated successfully.",
        "medicine": serialize_medicine(updated),
    }), 200


@medicines_bp.route("/<medicine_id>", methods=["DELETE"])
@admin_required
def delete_medicine(medicine_id: str):
    """Delete a medicine and its notifications (Admin only)."""
    existing = _get_medicine(medicine_id)

    if not existing:
        return jsonify({"error": "Medicine not found."}), 404

    medicines_table.delete_item(
        Key={"MedicineID": medicine_id},
        ConditionExpression="attribute_exists(MedicineID)",
    )

    _clear_medicine_notifications(medicine_id)

    return jsonify({
        "message": f"Medicine {medicine_id} deleted successfully."
    }), 200
