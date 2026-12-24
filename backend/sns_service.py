
"""
MediStock - AWS SNS Notification Service
File: backend/sns_service.py
Purpose: Sends email notifications using Amazon SNS.
"""

import boto3
from botocore.exceptions import ClientError, BotoCoreError

from config import Config


sns_client = boto3.client(
    "sns",
    region_name=Config.AWS_REGION
)


def send_notification(subject, message):
    """Publish a notification through the MediStock SNS topic."""

    if not Config.SNS_TOPIC_ARN:
        print("SNS Topic ARN is not configured.")
        return False

    try:
        response = sns_client.publish(
            TopicArn=Config.SNS_TOPIC_ARN,
            Subject=subject[:100],
            Message=message
        )

        print("SNS notification sent successfully.")
        print("Message ID:", response.get("MessageId"))

        return True

    except (ClientError, BotoCoreError) as error:
        print("SNS notification failed:", error)
        return False
