# MediStock
Medicine Inventory Management System deployed on AWS.
The demo link of the server is http://35.154.134.156 (Available only when server is running)
## Tech Stack
- Frontend: HTML, CSS, JavaScript
- Backend: Python, Flask, Gunicorn
- Database: Amazon DynamoDB
- Hosting: Amazon EC2 (Amazon Linux 2023), Nginx
- Alerts: Amazon SNS (email)
- Access: AWS IAM role

## Architecture
Browser -> Nginx (port 80) -> Gunicorn/Flask (port 5000) -> DynamoDB and SNS

## Deployment Steps
1. Launch an EC2 instance with an IAM role that allows DynamoDB and SNS.
2. Copy the project and install `backend/requirements.txt` in a Python 3.12 virtual environment. Also install `gunicorn`.
3. Create a `.env` file in the project root with `SECRET_KEY`, `AWS_REGION` and `SNS_TOPIC_ARN`.
4. Run `python create_tables.py` inside `backend`.
5. Run Gunicorn as a systemd service on `127.0.0.1:5000`.
6. Configure Nginx to forward port 80 to port 5000.
