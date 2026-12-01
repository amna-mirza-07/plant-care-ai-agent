from flask import Blueprint, jsonify
from services.dashboard_service import get_dashboard_summary

dashboard_bp = Blueprint("dashboard", __name__, url_prefix="/dashboard")


@dashboard_bp.get("")
def get_dashboard():
    summary = get_dashboard_summary()
    return jsonify({"success": True, **summary}), 200
