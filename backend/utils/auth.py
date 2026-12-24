"""
MediStock - Authentication & Role-Based Authorization Helpers
File: backend/utils/auth.py
Purpose: Handles secure password hashing, JWT token creation/verification,
         and Flask route decorators (@login_required, @admin_required).
"""

from datetime import datetime, timedelta, timezone
from functools import wraps

import jwt
from flask import g, jsonify, request
from werkzeug.security import check_password_hash, generate_password_hash

from config import Config


def hash_password(plain_password: str) -> str:
    """Turn a plain-text password into a secure, salted hash."""
    return generate_password_hash(plain_password)


def verify_password(plain_password: str, password_hash: str) -> bool:
    """Safely check a login password against its stored hash."""
    return check_password_hash(password_hash, plain_password)


def create_access_token(user: dict) -> str:
    """Create a signed JWT token containing basic user identity claims."""
    now = datetime.now(timezone.utc)
    payload = {
        "user_id": user["user_id"],
        "name": user["name"],
        "email": user["email"],
        "role": user["role"],
        "iat": now,
        "exp": now + timedelta(hours=Config.JWT_EXPIRY_HOURS),
    }
    return jwt.encode(payload, Config.SECRET_KEY, algorithm="HS256")


def decode_access_token(token: str) -> dict:
    """Decode and verify a JWT token's signature and expiration."""
    return jwt.decode(token, Config.SECRET_KEY, algorithms=["HS256"])


def _extract_bearer_token():
    """Read the token from the 'Authorization: Bearer <token>' header."""
    auth_header = request.headers.get("Authorization", "")
    parts = auth_header.split()
    if len(parts) == 2 and parts[0].lower() == "bearer":
        return parts[1]
    return None


def login_required(func):
    """Decorator that protects an API endpoint so only signed-in users can call it."""
    @wraps(func)
    def wrapper(*args, **kwargs):
        token = _extract_bearer_token()
        if not token:
            return jsonify({"error": "Authentication token is missing. Please sign in."}), 401

        try:
            g.current_user = decode_access_token(token)
        except jwt.ExpiredSignatureError:
            return jsonify({"error": "Your session has expired. Please sign in again."}), 401
        except jwt.InvalidTokenError:
            return jsonify({"error": "Invalid authentication token. Please sign in again."}), 401

        return func(*args, **kwargs)

    return wrapper


def admin_required(func):
    """Decorator that restricts an API endpoint to Admin users only."""
    @wraps(func)
    @login_required
    def wrapper(*args, **kwargs):
        if str(g.current_user.get("role", "")).lower() != "admin":
            return jsonify({"error": "Admin access required for this action."}), 403
        return func(*args, **kwargs)

    return wrapper
