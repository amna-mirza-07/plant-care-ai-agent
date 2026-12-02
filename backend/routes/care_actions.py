from flask import Blueprint, jsonify, request
from services.garden_scope import get_request_user_id
from services.plant_service import create_care_action, list_care_actions
from services.validation import ValidationError, parse_int_in_range

care_actions_bp = Blueprint("care_actions", __name__, url_prefix="/care-actions")


@care_actions_bp.get("")
def get_care_actions():
    raw_plant_id = request.args.get("plant_id")
    plant_id = (
        parse_int_in_range(raw_plant_id, "plant_id", minimum=1)
        if raw_plant_id is not None
        else None
    )
    raw_limit = request.args.get("limit")
    limit = (
        parse_int_in_range(raw_limit, "limit", minimum=1, maximum=200)
        if raw_limit is not None
        else 50
    )

    user_id = get_request_user_id()
    actions = list_care_actions(plant_id=plant_id, limit=limit, user_id=user_id)
    return (
        jsonify(
            {
                "success": True,
                "care_actions": [a.to_dict() for a in actions],
                "count": len(actions),
            }
        ),
        200,
    )


@care_actions_bp.post("")
def post_care_action():
    user_id = get_request_user_id()
    payload = request.get_json(silent=True)
    if payload is None:
        raise ValidationError("Request body must be valid JSON.")
    action, plant = create_care_action(payload, user_id=user_id)
    return (
        jsonify(
            {
                "success": True,
                "care_action": action.to_dict(),
                "plant": plant.to_dict(),
            }
        ),
        201,
    )
