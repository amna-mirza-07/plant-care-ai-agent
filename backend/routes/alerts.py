from flask import Blueprint, jsonify, request
from services.garden_scope import get_request_user_id
from services.plant_service import list_alerts, resolve_alert
from services.validation import ValidationError, parse_int_in_range

alerts_bp = Blueprint("alerts", __name__, url_prefix="/alerts")


@alerts_bp.get("")
def get_alerts():
    resolved_param = request.args.get("resolved")
    resolved = None
    if resolved_param is not None:
        lowered = resolved_param.strip().lower()
        if lowered == "true":
            resolved = True
        elif lowered == "false":
            resolved = False
        else:
            raise ValidationError("Query parameter 'resolved' must be 'true' or 'false'.")

    raw_plant_id = request.args.get("plant_id")
    plant_id = (
        parse_int_in_range(raw_plant_id, "plant_id", minimum=1)
        if raw_plant_id is not None
        else None
    )

    user_id = get_request_user_id()
    alerts = list_alerts(resolved=resolved, plant_id=plant_id, user_id=user_id)
    return (
        jsonify(
            {
                "success": True,
                "alerts": [a.to_dict() for a in alerts],
                "count": len(alerts),
            }
        ),
        200,
    )


@alerts_bp.patch("/<int:alert_id>/resolve")
def patch_resolve_alert(alert_id: int):
    user_id = get_request_user_id()
    alert = resolve_alert(alert_id, user_id=user_id)
    return jsonify({"success": True, "alert": alert.to_dict()}), 200
