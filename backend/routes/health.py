from flask import Blueprint, jsonify
from sqlalchemy import text
from database.db import db

health_bp = Blueprint("health", __name__)


@health_bp.get("/health")
def health_check():
    db.session.execute(text("SELECT 1"))
    return (
        jsonify(
            {
                "success": True,
                "status": "ok",
                "service": "plant-care-agent-backend",
                "database": "connected",
            }
        ),
        200,
    )
