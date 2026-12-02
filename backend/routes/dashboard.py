from flask import Blueprint, jsonify
from services.dashboard_service import get_dashboard_summary
from services.garden_scope import get_request_user_id

dashboard_bp = Blueprint("dashboard", __name__, url_prefix="/dashboard")


@dashboard_bp.get("")
def get_dashboard():
    user_id = get_request_user_id()
    summary = get_dashboard_summary(user_id=user_id, demo_only=False)
    return jsonify({"success": True, **summary}), 200
