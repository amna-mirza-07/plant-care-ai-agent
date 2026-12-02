import sys
from pathlib import Path

BACKEND_DIR = Path(__file__).resolve().parent
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from flask import Flask, jsonify  # noqa: E402
from flask_cors import CORS  # noqa: E402
from sqlalchemy.exc import IntegrityError  # noqa: E402

from config import Config  # noqa: E402
from database import db, init_db, seed_demo_data  # noqa: E402
from routes import register_routes  # noqa: E402
from services.auth_service import enforce_csrf_for_authenticated_request  # noqa: E402
from services.validation import ValidationError  # noqa: E402


def create_app(test_config: dict | None = None, seed_on_init: bool = True) -> Flask:
    app = Flask(__name__)
    app.config.from_object(Config)
    app.config.setdefault("MAX_CONTENT_LENGTH", 6 * 1024 * 1024)
    app.config.setdefault("UPLOAD_FOLDER", str(BACKEND_DIR / "uploads"))
    if test_config:
        app.config.update(test_config)
        if test_config.get("TESTING") and "DEMO_READ_ONLY" not in test_config:
            app.config["DEMO_READ_ONLY"] = False
        if "FLASK_ENV" in test_config:
            is_prod = str(test_config["FLASK_ENV"]).strip().lower() == "production"
            app.config["IS_PRODUCTION"] = is_prod
            if "DEBUG" not in test_config:
                app.config["DEBUG"] = not is_prod
            if "SESSION_COOKIE_SECURE" not in test_config:
                app.config["SESSION_COOKIE_SECURE"] = is_prod

    allowed_origins = [
        origin for origin in app.config.get("CORS_ORIGINS", []) if origin != "*"
    ]
    CORS(
        app,
        resources={r"/api/*": {"origins": allowed_origins}},
        supports_credentials=True,
        allow_headers=["Content-Type", "X-CSRF-Token"],
        methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    )

    init_db(app)
    if seed_on_init:
        with app.app_context():
            seed_demo_data()

    app.before_request(enforce_csrf_for_authenticated_request)
    register_routes(app)

    @app.errorhandler(ValidationError)
    def handle_validation_error(err: ValidationError):
        return jsonify({"success": False, "error": err.message}), err.status_code

    @app.errorhandler(ValueError)
    def handle_value_error(err: ValueError):
        db.session.rollback()
        return jsonify({"success": False, "error": str(err)}), 400

    @app.errorhandler(IntegrityError)
    def handle_integrity_error(_err: IntegrityError):
        db.session.rollback()
        return (
            jsonify(
                {
                    "success": False,
                    "error": "Database constraint violation.",
                }
            ),
            400,
        )

    @app.errorhandler(404)
    def handle_not_found(_err):
        return jsonify({"success": False, "error": "Resource not found."}), 404

    @app.errorhandler(405)
    def handle_method_not_allowed(_err):
        return jsonify({"success": False, "error": "Method not allowed."}), 405

    @app.errorhandler(413)
    def handle_payload_too_large(_err):
        return jsonify({"success": False, "error": "Request payload too large."}), 413

    @app.errorhandler(500)
    def handle_internal_error(_err):
        db.session.rollback()
        return jsonify({"success": False, "error": "Internal server error."}), 500

    return app


app = create_app()

if __name__ == "__main__":
    app.run(host="0.0.0.0", port=app.config["PORT"], debug=app.config["DEBUG"])
