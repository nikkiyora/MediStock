
"""
MediStock - Main Flask Application Entry Point
File: backend/app.py
Purpose: Connects all REST API blueprints, initializes DynamoDB,
         serves frontend HTML/CSS/JS pages, and handles errors cleanly.
"""

import os
from pathlib import Path

from flask import Flask, jsonify, request, send_from_directory

from config import Config
from database import init_db

from routes.auth_routes import auth_bp
from routes.dashboard_routes import dashboard_bp
from routes.medicine_routes import medicines_bp
from routes.stock_routes import stock_bp
from routes.notification_routes import notification_bp


BACKEND_DIR = Path(__file__).resolve().parent
FRONTEND_DIR = BACKEND_DIR.parent / "frontend"


def create_app() -> Flask:
    """Create and configure the MediStock Flask application."""

    app = Flask(
        __name__,
        static_folder=str(FRONTEND_DIR),
        static_url_path="",
    )

    app.config["SECRET_KEY"] = Config.SECRET_KEY

    # Register all REST API blueprints.
    app.register_blueprint(auth_bp)
    app.register_blueprint(medicines_bp)
    app.register_blueprint(stock_bp)
    app.register_blueprint(dashboard_bp)
    app.register_blueprint(notification_bp)

    # Health check endpoint.
    @app.route("/api/health", methods=["GET"])
    def health_check():
        return jsonify({
            "status": "ok",
            "app": "MediStock",
            "database": "DynamoDB",
        }), 200

    # Serve frontend home page.
    @app.route("/", methods=["GET"])
    def serve_home():
        return send_from_directory(app.static_folder, "index.html")

    # Handle 404 errors.
    @app.errorhandler(404)
    def handle_not_found(error):
        if request.path.startswith("/api/"):
            return jsonify({
                "error": "API endpoint not found."
            }), 404

        return send_from_directory(
            app.static_folder,
            "index.html",
        ), 404

    # Handle 405 errors.
    @app.errorhandler(405)
    def handle_method_not_allowed(error):
        if request.path.startswith("/api/"):
            return jsonify({
                "error": "HTTP method not allowed for this endpoint."
            }), 405

        return "Method Not Allowed", 405

    # Handle 500 errors.
    @app.errorhandler(500)
    def handle_internal_error(error):
        if request.path.startswith("/api/"):
            return jsonify({
                "error": "An unexpected server error occurred."
            }), 500

        return "Internal Server Error", 500

    return app


# Create Flask application.
app = create_app()


if __name__ == "__main__":

    # Initialize and verify DynamoDB tables.
    init_db()

    debug_mode = os.getenv("DEBUG", "true").lower() == "true"

    print("\n======================================")
    print("       MediStock Backend Server")
    print("======================================")
    print(f"Server URL: http://127.0.0.1:{Config.PORT}")
    print("Database: DynamoDB")
    print("Press CTRL+C to stop the server.")
    print("======================================\n")

    app.run(
        host="127.0.0.1",
        port=Config.PORT,
        debug=debug_mode,
    )
