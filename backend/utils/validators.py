
"""
MediStock - Input Validation, ID Generation & Expiry Calculation
File: backend/utils/validators.py
Purpose: Validates incoming JSON data, calculates expiry status,
         and formats DynamoDB medicine records for JSON APIs.
"""

import re
import uuid
from decimal import Decimal, InvalidOperation
from datetime import date, datetime

from config import Config

ALLOWED_ROLES = {"admin", "staff"}

ALLOWED_CATEGORIES = {
    "Tablet",
    "Capsule",
    "Syrup",
    "Injection",
    "Ointment",
    "Drops",
    "Vaccine",
    "Surgical",
    "Other",
}

EMAIL_REGEX = re.compile(r"^[^\s@]+@[^\s@]+\.[^\s@]+$")


def generate_id(prefix: str) -> str:
    """Create a short, readable unique identifier."""
    return f"{prefix}-{uuid.uuid4().hex[:6].upper()}"


def is_valid_email(email: str) -> bool:
    """Check whether an email address looks structurally valid."""
    return bool(email and EMAIL_REGEX.match(email.strip()))


def parse_iso_date(value: str):
    """Parse a YYYY-MM-DD date string into a Python date object."""
    if not value or not isinstance(value, str):
        return None

    try:
        return datetime.strptime(value[:10], "%Y-%m-%d").date()
    except ValueError:
        return None


def compute_expiry_info(expiry_date_str: str) -> dict:
    """Classify a medicine as expired, expiring_soon, or valid."""
    exp_date = parse_iso_date(expiry_date_str)

    if not exp_date:
        return {
            "expiry_status": "valid",
            "days_to_expiry": None,
        }

    days_left = (exp_date - date.today()).days

    if days_left < 0:
        status = "expired"
    elif days_left <= Config.EXPIRY_WARNING_DAYS:
        status = "expiring_soon"
    else:
        status = "valid"

    return {
        "expiry_status": status,
        "days_to_expiry": days_left,
    }


def serialize_medicine(doc: dict) -> dict:
    """Convert a DynamoDB medicine record into a JSON-friendly dictionary."""
    if not doc:
        return {}

    expiry_info = compute_expiry_info(doc.get("expiry_date", ""))

    return {
        "medicine_id": doc.get("medicine_id") or doc.get("MedicineID"),
        "name": doc.get("name"),
        "category": doc.get("category"),
        "manufacturer": doc.get("manufacturer"),
        "batch_number": doc.get("batch_number"),
        "manufacturing_date": doc.get("manufacturing_date"),
        "expiry_date": doc.get("expiry_date"),
        "quantity": int(doc.get("quantity", 0)),
        "min_stock_level": int(doc.get("min_stock_level", 0)),
        "price": round(float(doc.get("price", 0)), 2),
        "supplier": doc.get("supplier"),
        "date_added": doc.get("date_added"),
        "expiry_status": expiry_info["expiry_status"],
        "days_to_expiry": expiry_info["days_to_expiry"],
    }


def validate_medicine_payload(data: dict):
    """
    Validate incoming medicine fields for create/update requests.
    Returns (cleaned_data, error_message).
    """

    if not isinstance(data, dict):
        return None, "Invalid JSON request body."

    required_text_fields = {
        "name": "Medicine Name",
        "category": "Category",
        "manufacturer": "Manufacturer",
        "batch_number": "Batch Number",
        "supplier": "Supplier Information",
    }

    cleaned = {}

    for key, label in required_text_fields.items():
        val = str(data.get(key, "")).strip()

        if not val:
            return None, f"{label} is required."

        cleaned[key] = val

    if cleaned["category"] not in ALLOWED_CATEGORIES:
        return None, (
            f"Invalid category. Choose one of: "
            f"{', '.join(sorted(ALLOWED_CATEGORIES))}."
        )

    # Validate dates
    mfg_raw = str(data.get("manufacturing_date", "")).strip()[:10]
    exp_raw = str(data.get("expiry_date", "")).strip()[:10]

    mfg_date = parse_iso_date(mfg_raw)
    exp_date = parse_iso_date(exp_raw)

    if not mfg_date:
        return None, "Manufacturing Date must be a valid date (YYYY-MM-DD)."

    if not exp_date:
        return None, "Expiry Date must be a valid date (YYYY-MM-DD)."

    if exp_date <= mfg_date:
        return None, "Expiry Date must be after the Manufacturing Date."

    cleaned["manufacturing_date"] = mfg_date.isoformat()
    cleaned["expiry_date"] = exp_date.isoformat()

    # Validate quantity
    try:
        quantity = int(data.get("quantity"))

        if quantity < 0:
            raise ValueError()

    except (TypeError, ValueError):
        return None, "Available Quantity must be a whole number (0 or greater)."

    # Validate minimum stock level
    try:
        min_stock_level = int(data.get("min_stock_level"))

        if min_stock_level < 0:
            raise ValueError()

    except (TypeError, ValueError):
        return None, "Minimum Stock Level must be a whole number (0 or greater)."

    # Validate price using Decimal (DynamoDB does not accept Python floats)
    try:
        price = Decimal(str(data.get("price")))

        if not price.is_finite() or price < 0:
            raise ValueError()

        price = price.quantize(Decimal("0.01"))

    except (InvalidOperation, TypeError, ValueError):
        return None, "Unit Price must be a valid number (0 or greater)."

    cleaned["quantity"] = quantity
    cleaned["min_stock_level"] = min_stock_level
    cleaned["price"] = price

    return cleaned, None
