
"""
MediStock - DynamoDB Database Connection
File: backend/database.py
Purpose: Connects Flask to AWS DynamoDB and exposes
         the four MediStock tables.
"""

import boto3
from botocore.exceptions import ClientError, BotoCoreError

from config import Config


# Connect to AWS DynamoDB
dynamodb = boto3.resource(
    "dynamodb",
    region_name=Config.AWS_REGION
)


# Connect to the four existing DynamoDB tables
users_table = dynamodb.Table(Config.USERS_TABLE)

medicines_table = dynamodb.Table(Config.MEDICINES_TABLE)

stock_transactions_table = dynamodb.Table(
    Config.STOCK_TRANSACTIONS_TABLE
)

notifications_table = dynamodb.Table(
    Config.NOTIFICATIONS_TABLE
)


def init_db():
    """Verify that all four DynamoDB tables are ACTIVE."""

    tables = {
        "Users": users_table,
        "Medicines": medicines_table,
        "Stock Transactions": stock_transactions_table,
        "Notifications": notifications_table
    }

    try:
        for name, table in tables.items():
            table.load()

            if table.table_status != "ACTIVE":
                raise RuntimeError(
                    f"{name} table is not ACTIVE. "
                    f"Current status: {table.table_status}"
                )

            print(f"{name} table: ACTIVE")

        print("DynamoDB connection successful!")
        return True

    except (ClientError, BotoCoreError) as exc:
        raise RuntimeError(
            f"DynamoDB connection failed: {exc}"
        ) from exc
