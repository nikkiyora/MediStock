
"""
MediStock - Automatic Low-Stock & Expiry Notification Engine
File: backend/utils/notifications.py
Purpose: Uses DynamoDB to create, update, and clear medicine alerts.
"""

from datetime import datetime, timezone

from boto3.dynamodb.conditions import Key
from botocore.exceptions import ClientError

from database import medicines_table, notifications_table
from utils.validators import compute_expiry_info, generate_id


def _utc_now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def serialize_notification(doc: dict) -> dict:
    if not doc:
        return {}

    return {
        "notification_id": doc.get("NotificationID"),
        "medicine_id": doc.get("medicine_id"),
        "notification_type": doc.get("notification_type"),
        "message": doc.get("message"),
        "created_date": doc.get("created_date"),
        "status": doc.get("status", "unread"),
    }


def _get_alert(medicine_id: str, notification_type: str):
    response = notifications_table.query(
        IndexName="MedicineTypeIndex",
        KeyConditionExpression=(
            Key("MedicineID").eq(medicine_id)
            & Key("NotificationType").eq(notification_type)
        ),
    )

    return response.get("Items", [])


def _upsert_alert(medicine_id: str, notification_type: str, message: str):
    existing = _get_alert(medicine_id, notification_type)

    if existing:
        alert = existing[0]

        if alert.get("message") != message:
            notifications_table.update_item(
                Key={"NotificationID": alert["NotificationID"]},
                UpdateExpression="SET #msg = :message",
                ExpressionAttributeNames={"#msg": "message"},
                ExpressionAttributeValues={":message": message},
            )
    else:
        notifications_table.put_item(
            Item={
                "NotificationID": generate_id("NTF"),
                "MedicineID": medicine_id,
                "NotificationType": notification_type,
                "medicine_id": medicine_id,
                "notification_type": notification_type,
                "message": message,
                "created_date": _utc_now_iso(),
                "status": "unread",
            }
        )


def _clear_alert(medicine_id: str, notification_types: list):
    for notification_type in notification_types:
        alerts = _get_alert(medicine_id, notification_type)

        for alert in alerts:
            notifications_table.delete_item(
                Key={"NotificationID": alert["NotificationID"]}
            )


def sync_alerts_for_medicine(med: dict):
    if not med:
        return

    med_id = med["medicine_id"]
    name = med.get("name", med_id)
    batch = med.get("batch_number", "")
    qty = int(med.get("quantity", 0))
    min_level = int(med.get("min_stock_level", 0))

    # 1. Stock alerts
    if qty <= 0:
        _clear_alert(med_id, ["low_stock"])
        _upsert_alert(
            med_id,
            "out_of_stock",
            f"{name} (Batch {batch}) is out of stock.",
        )
    elif qty <= min_level:
        _clear_alert(med_id, ["out_of_stock"])
        _upsert_alert(
            med_id,
            "low_stock",
            f"{name} (Batch {batch}) is running low: "
            f"{qty} units left (min: {min_level}).",
        )
    else:
        _clear_alert(med_id, ["low_stock", "out_of_stock"])

    # 2. Expiry alerts
    expiry_info = compute_expiry_info(med.get("expiry_date", ""))
    status = expiry_info["expiry_status"]
    days_left = expiry_info["days_to_expiry"]

    if status == "expired":
        _clear_alert(med_id, ["expiring_soon"])
        _upsert_alert(
            med_id,
            "expired",
            f"{name} (Batch {batch}) has expired on "
            f"{med.get('expiry_date')}.",
        )
    elif status == "expiring_soon":
        _clear_alert(med_id, ["expired"])
        day_label = "today" if days_left == 0 else f"in {days_left} day(s)"
        _upsert_alert(
            med_id,
            "expiring_soon",
            f"{name} (Batch {batch}) expires {day_label} "
            f"({med.get('expiry_date')}).",
        )
    else:
        _clear_alert(med_id, ["expired", "expiring_soon"])


def sync_all_medicine_alerts() -> int:
    response = medicines_table.scan()
    medicines = response.get("Items", [])

    count = 0

    for med in medicines:
        sync_alerts_for_medicine(med)
        count += 1

    return count
