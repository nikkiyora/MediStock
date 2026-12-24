"""
MediStock - DynamoDB Authentication REST API Routes
File: backend/routes/auth_routes.py
Purpose: Registration, login and current-user authentication.
"""

from datetime import datetime, timezone

from flask import Blueprint, g, jsonify, request
from boto3.dynamodb.conditions import Key
from botocore.exceptions import ClientError

from database import users_table
from utils.auth import (
    create_access_token,
    hash_password,
    login_required,
    verify_password,
)
from utils.validators import generate_id, is_valid_email


auth_bp = Blueprint(
    "auth",
    __name__,
    url_prefix="/api/auth"
)


def _serialize_user(user: dict) -> dict:
    """Return safe public user fields."""

    return {
        "user_id": user["user_id"],
        "name": user["name"],
        "email": user["email"],
        "role": user["role"],
        "created_at": user.get("created_at"),
    }


def _get_user_by_email(email):
    """Find user through EmailIndex and retrieve the full record."""

    response = users_table.query(
        IndexName="EmailIndex",
        KeyConditionExpression=Key("email").eq(email)
    )

    items = response.get("Items", [])

    if not items:
        return None

    user_id = items[0].get("UserID")

    if not user_id:
        return None

    full_response = users_table.get_item(
        Key={"UserID": user_id}
    )

    return full_response.get("Item")


@auth_bp.route("/register", methods=["POST"])
def register():
    """Register a new Staff user."""

    data = request.get_json(silent=True) or {}

    name = str(data.get("name", "")).strip()
    email = str(data.get("email", "")).strip().lower()
    password = str(data.get("password", ""))

    # Public registration always creates Staff accounts.
    # Admin privileges must be assigned through a controlled process.
    role = "staff"

    if len(name) < 2:
        return jsonify({
            "error": "Full name must be at least 2 characters."
        }), 400

    if not is_valid_email(email):
        return jsonify({
            "error": "Please provide a valid email address."
        }), 400

    if len(password) < 6:
        return jsonify({
            "error": "Password must be at least 6 characters long."
        }), 400

    try:
        if _get_user_by_email(email):
            return jsonify({
                "error": "An account with this email already exists."
            }), 409

        user_doc = {
            "UserID": generate_id("USR"),
            "name": name,
            "email": email,
            "Email": email,
            "password_hash": hash_password(password),
            "role": role,
            "created_at": datetime.now(timezone.utc).isoformat(),
        }

        user_doc["user_id"] = user_doc["UserID"]

        users_table.put_item(
            Item=user_doc,
            ConditionExpression="attribute_not_exists(UserID)"
        )

        token = create_access_token(user_doc)

        return jsonify({
            "message": "Account registered successfully.",
            "token": token,
            "user": _serialize_user(user_doc),
        }), 201

    except ClientError as error:
        error_code = error.response.get("Error", {}).get("Code")

        if error_code == "ConditionalCheckFailedException":
            return jsonify({
                "error": "User ID already exists. Please try again."
            }), 409

        return jsonify({
            "error": "Unable to register account."
        }), 500


@auth_bp.route("/login", methods=["POST"])
def login():
    """Verify credentials and issue a JWT token."""

    data = request.get_json(silent=True) or {}

    email = str(data.get("email", "")).strip().lower()
    password = str(data.get("password", ""))

    if not is_valid_email(email) or not password:
        return jsonify({
            "error": "Email and password are required."
        }), 400

    try:
        user_doc = _get_user_by_email(email)

        if not user_doc or not verify_password(
            password,
            user_doc.get("password_hash", "")
        ):
            return jsonify({
                "error": "Invalid email or password."
            }), 401

        token = create_access_token(user_doc)

        return jsonify({
            "message": "Login successful.",
            "token": token,
            "user": _serialize_user(user_doc),
        }), 200

    except ClientError:
        return jsonify({
            "error": "Unable to process login."
        }), 500


@auth_bp.route("/me", methods=["GET"])
@login_required
def get_current_user():
    """Return the currently signed-in user's profile."""

    try:
        response = users_table.get_item(
            Key={"UserID": g.current_user["user_id"]}
        )

        user_doc = response.get("Item")

        if not user_doc:
            return jsonify({
                "error": "User account not found."
            }), 404

        return jsonify({
            "user": _serialize_user(user_doc)
        }), 200

    except ClientError:
        return jsonify({
            "error": "Unable to fetch user profile."
        }), 500