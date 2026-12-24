"""
MediStock - Application & AWS Configuration
File: backend/config.py
Purpose: Loads app secrets, DynamoDB table names, AWS Region, and SNS topic
         ARN from environment variables (.env). Never hardcode AWS keys here!
"""

import os
from pathlib import Path
from dotenv import load_dotenv

PROJECT_ROOT = Path(__file__).resolve().parent.parent
load_dotenv(PROJECT_ROOT / ".env")


class Config:
    # Flask & Auth settings
    SECRET_KEY = os.getenv("SECRET_KEY", "dev-secret-key-change-in-production")
    JWT_EXPIRY_HOURS = int(os.getenv("JWT_EXPIRY_HOURS", 24))
    EXPIRY_WARNING_DAYS = int(os.getenv("EXPIRY_WARNING_DAYS", 30))
    PORT = int(os.getenv("PORT", 5000))
    DEBUG = os.getenv("DEBUG", "false").lower() == "true"

    # AWS Region (DynamoDB, SNS, and EC2 should all use the same region)
    AWS_REGION = os.getenv("AWS_REGION", "ap-south-1")

    # Amazon DynamoDB table names
    USERS_TABLE = os.getenv("USERS_TABLE", "MediStock_Users")
    MEDICINES_TABLE = os.getenv("MEDICINES_TABLE", "MediStock_Medicines")
    STOCK_TRANSACTIONS_TABLE = os.getenv(
        "STOCK_TRANSACTIONS_TABLE", "MediStock_StockTransactions"
    )
    NOTIFICATIONS_TABLE = os.getenv("NOTIFICATIONS_TABLE", "MediStock_Notifications")

    # Amazon SNS Topic ARN for low-stock and expiry email/SMS alerts
    SNS_TOPIC_ARN = os.getenv("SNS_TOPIC_ARN", "").strip()