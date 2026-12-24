
import boto3
from config import Config

# Connect to DynamoDB
dynamodb = boto3.resource(
    'dynamodb',
    region_name=Config.AWS_REGION
)

print("Connected to DynamoDB!")

# Define MediStock tables
tables = [
    {
        'name': 'MediStock_Users',
        'key': 'UserID'
    },
    {
        'name': 'MediStock_Medicines',
        'key': 'MedicineID'
    },
    {
        'name': 'MediStock_StockTransactions',
        'key': 'TransactionID'
    },
    {
        'name': 'MediStock_Notifications',
        'key': 'NotificationID'
    }
]

# Create tables
for item in tables:

    table_name = item['name']
    primary_key = item['key']

    existing_tables = dynamodb.meta.client.list_tables()['TableNames']

    if table_name in existing_tables:
        print(f"{table_name} already exists!")
        continue

    table = dynamodb.create_table(
        TableName=table_name,
        KeySchema=[
            {
                'AttributeName': primary_key,
                'KeyType': 'HASH'
            }
        ],
        AttributeDefinitions=[
            {
                'AttributeName': primary_key,
                'AttributeType': 'S'
            }
        ],
        BillingMode='PAY_PER_REQUEST'
    )

    table.wait_until_exists()

    print(f"{table_name} created successfully!")

print("\nAll DynamoDB table checks completed!")
