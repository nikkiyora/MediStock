
"""
MediStock - Notification REST API Routes
File: backend/routes/notification_routes.py
Purpose: Fetch notifications, count unread alerts,
         and mark notifications as read using DynamoDB.
"""

from flask import Blueprint, jsonify
from botocore.exceptions import ClientError

from database import notifications_table
from utils.auth import login_required
from utils.notifications import serialize_notification


notification_bp = Blueprint(
    "notifications",
    __name__,
    url_prefix="/api/notifications"
)


def get_all_notifications():
    """Fetch all notifications using DynamoDB pagination."""

    items = []
    scan_kwargs = {}

    while True:
        response = notifications_table.scan(**scan_kwargs)
        items.extend(response.get("Items", []))

        last_key = response.get("LastEvaluatedKey")

        if not last_key:
            break

        scan_kwargs["ExclusiveStartKey"] = last_key

    return items


@notification_bp.route("", methods=["GET"])
@login_required
def get_notifications():

    try:
        items = get_all_notifications()

        items.sort(
            key=lambda item: item.get("created_date", ""),
            reverse=True
        )

        notifications = [
            serialize_notification(item)
            for item in items
        ]

        unread_count = sum(
            1 for item in items
            if item.get("status", "unread") == "unread"
        )

        return jsonify({
            "notifications": notifications,
            "total": len(notifications),
            "unread_count": unread_count
        }), 200

    except ClientError:
        return jsonify({
            "error": "Unable to fetch notifications."
        }), 500


@notification_bp.route("/unread-count", methods=["GET"])
@login_required
def get_unread_count():

    try:
        items = get_all_notifications()

        unread_count = sum(
            1 for item in items
            if item.get("status", "unread") == "unread"
        )

        return jsonify({
            "unread_count": unread_count
        }), 200

    except ClientError:
        return jsonify({
            "error": "Unable to fetch unread count."
        }), 500


@notification_bp.route("/<notification_id>/read", methods=["PUT"])
@login_required
def mark_notification_read(notification_id):

    try:
        response = notifications_table.update_item(
            Key={
                "NotificationID": notification_id
            },
            UpdateExpression="SET #status = :status",
            ConditionExpression="attribute_exists(NotificationID)",
            ExpressionAttributeNames={
                "#status": "status"
            },
            ExpressionAttributeValues={
                ":status": "read"
            },
            ReturnValues="ALL_NEW"
        )

        notification = serialize_notification(
            response.get("Attributes", {})
        )

        return jsonify({
            "message": "Notification marked as read.",
            "notification": notification
        }), 200

    except ClientError as exc:
        error_code = exc.response.get("Error", {}).get("Code")

        if error_code == "ConditionalCheckFailedException":
            return jsonify({
                "error": "Notification not found."
            }), 404

        return jsonify({
            "error": "Unable to update notification."
        }), 500


@notification_bp.route("/read-all", methods=["PUT"])
@login_required
def mark_all_notifications_read():

    try:
        items = get_all_notifications()
        updated_count = 0

        for item in items:
            notifications_table.update_item(
                Key={
                    "NotificationID": item["NotificationID"]
                },
                UpdateExpression="SET #status = :status",
                ExpressionAttributeNames={
                    "#status": "status"
                },
                ExpressionAttributeValues={
                    ":status": "read"
                }
            )

            updated_count += 1

        return jsonify({
            "message": "All notifications marked as read.",
            "updated_count": updated_count
        }), 200

    except ClientError:
        return jsonify({
            "error": "Unable to mark all notifications as read."
        }), 500
