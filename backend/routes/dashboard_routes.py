
"""
MediStock - Dashboard, Expiry Tracking & Notifications Routes
File: backend/routes/dashboard_routes.py
Purpose: Dashboard KPIs, expiry schedules, and notification management.
"""

from flask import Blueprint, jsonify, request
from boto3.dynamodb.conditions import Attr
from botocore.exceptions import ClientError

from database import medicines_table, notifications_table
from utils.auth import login_required
from utils.notifications import (
    serialize_notification,
    sync_all_medicine_alerts,
)
from utils.validators import serialize_medicine

dashboard_bp = Blueprint("dashboard", __name__, url_prefix="/api")


def _scan_table(table):
    """Retrieve all records from a DynamoDB table, handling pagination."""
    items = []
    response = table.scan()
    items.extend(response.get("Items", []))

    while "LastEvaluatedKey" in response:
        response = table.scan(
            ExclusiveStartKey=response["LastEvaluatedKey"]
        )
        items.extend(response.get("Items", []))

    return items


def _get_unread_count():
    """Count unread notifications using pagination."""
    count = 0
    response = notifications_table.scan(
        FilterExpression=Attr("status").eq("unread"),
        Select="COUNT",
    )
    count += response.get("Count", 0)

    while "LastEvaluatedKey" in response:
        response = notifications_table.scan(
            FilterExpression=Attr("status").eq("unread"),
            Select="COUNT",
            ExclusiveStartKey=response["LastEvaluatedKey"],
        )
        count += response.get("Count", 0)

    return count


@dashboard_bp.route("/dashboard/summary", methods=["GET"])
@login_required
def get_dashboard_summary():
    """Calculate live inventory KPIs and recent alerts."""
    sync_all_medicine_alerts()

    all_docs = _scan_table(medicines_table)
    serialized = [serialize_medicine(doc) for doc in all_docs]

    total_medicines = len(serialized)
    total_available_stock = sum(m["quantity"] for m in serialized)
    total_inventory_value = round(
        sum(m["quantity"] * m["price"] for m in serialized), 2
    )
    low_stock_count = sum(
        1 for m in serialized
        if m["quantity"] <= m["min_stock_level"]
    )
    expired_count = sum(
        1 for m in serialized if m["expiry_status"] == "expired"
    )
    expiring_soon_count = sum(
        1 for m in serialized if m["expiry_status"] == "expiring_soon"
    )

    recently_added = sorted(
        serialized,
        key=lambda m: m.get("date_added") or "",
        reverse=True,
    )[:6]

    notif_docs = sorted(
        _scan_table(notifications_table),
        key=lambda n: n.get("created_date") or "",
        reverse=True,
    )[:6]

    unread_count = _get_unread_count()

    return jsonify({
        "total_medicines": total_medicines,
        "total_available_stock": total_available_stock,
        "total_inventory_value": total_inventory_value,
        "low_stock_count": low_stock_count,
        "expired_count": expired_count,
        "expiring_soon_count": expiring_soon_count,
        "unread_notifications": unread_count,
        "recently_added": recently_added,
        "recent_notifications": [
            serialize_notification(n) for n in notif_docs
        ],
    }), 200


@dashboard_bp.route("/expiry", methods=["GET"])
@login_required
def get_expiry_schedule():
    """Return expiry counts and a filtered medicine list."""
    filter_type = request.args.get("filter", "all").strip().lower()

    docs = _scan_table(medicines_table)
    serialized = [serialize_medicine(doc) for doc in docs]

    counts = {
        "expired": sum(
            1 for m in serialized if m["expiry_status"] == "expired"
        ),
        "expiring_soon": sum(
            1 for m in serialized if m["expiry_status"] == "expiring_soon"
        ),
        "valid": sum(
            1 for m in serialized if m["expiry_status"] == "valid"
        ),
    }

    if filter_type in {"expired", "expiring_soon", "valid"}:
        filtered = [
            m for m in serialized
            if m["expiry_status"] == filter_type
        ]
    else:
        filtered = serialized

    filtered.sort(key=lambda m: m.get("expiry_date") or "")

    return jsonify({
        "counts": counts,
        "medicines": filtered,
    }), 200


@dashboard_bp.route("/notifications", methods=["GET"])
@login_required
def list_notifications():
    """Return all notifications, newest first."""
    docs = _scan_table(notifications_table)

    docs.sort(
        key=lambda n: n.get("created_date") or "",
        reverse=True,
    )

    notifications = [
        serialize_notification(doc) for doc in docs
    ]

    unread_count = sum(
        1 for n in notifications if n["status"] == "unread"
    )

    return jsonify({
        "notifications": notifications,
        "unread_count": unread_count,
    }), 200


@dashboard_bp.route("/notifications/sync", methods=["POST"])
@login_required
def sync_notifications():
    """Refresh all medicine alerts."""
    scanned = sync_all_medicine_alerts()
    unread_count = _get_unread_count()

    return jsonify({
        "message": f"Scanned {scanned} medicine record(s).",
        "scanned": scanned,
        "unread_count": unread_count,
    }), 200


@dashboard_bp.route(
    "/notifications/<notification_id>/read",
    methods=["PUT"],
)
@login_required
def mark_notification_read(notification_id: str):
    """Mark one notification as read."""
    try:
        response = notifications_table.update_item(
            Key={"NotificationID": notification_id},
            UpdateExpression="SET #status = :read",
            ConditionExpression="attribute_exists(NotificationID)",
            ExpressionAttributeNames={"#status": "status"},
            ExpressionAttributeValues={":read": "read"},
            ReturnValues="UPDATED_NEW",
        )
    except ClientError as exc:
        if exc.response["Error"]["Code"] == "ConditionalCheckFailedException":
            return jsonify({"error": "Notification not found."}), 404
        raise

    return jsonify({
        "message": "Notification marked as read."
    }), 200


@dashboard_bp.route("/notifications/read-all", methods=["PUT"])
@login_required
def mark_all_notifications_read():
    """Mark every unread notification as read."""
    docs = _scan_table(notifications_table)
    updated_count = 0

    for doc in docs:
        if doc.get("status") == "unread":
            notifications_table.update_item(
                Key={"NotificationID": doc["NotificationID"]},
                UpdateExpression="SET #status = :read",
                ExpressionAttributeNames={"#status": "status"},
                ExpressionAttributeValues={":read": "read"},
            )
            updated_count += 1

    return jsonify({
        "message": "All notifications marked as read.",
        "updated_count": updated_count,
    }), 200
