from flask import Blueprint, jsonify, request
from services.garden_scope import get_request_user_id
from services.plant_service import (
    create_plant,
    delete_plant,
    get_plant_or_404,
    list_plants,
    update_plant,
)
from services.validation import ValidationError

plants_bp = Blueprint("plants", __name__, url_prefix="/plants")


@plants_bp.get("")
def get_plants():
    user_id = get_request_user_id()
    status = request.args.get("status")
    search = request.args.get("search")
    plants = list_plants(
        status=status,
        search=search,
        user_id=user_id,
        personal_only=(user_id is not None),
    )
    return (
        jsonify(
            {
                "success": True,
                "plants": [p.to_dict() for p in plants],
                "count": len(plants),
            }
        ),
        200,
    )


@plants_bp.get("/<int:plant_id>")
def get_plant(plant_id: int):
    user_id = get_request_user_id()
    plant = get_plant_or_404(plant_id, user_id=user_id, allow_demo=False)
    return jsonify({"success": True, "plant": plant.to_dict()}), 200


@plants_bp.post("")
def post_plant():
    user_id = get_request_user_id()
    payload = request.get_json(silent=True)
    if payload is None:
        raise ValidationError("Request body must be valid JSON.")
    plant = create_plant(
        payload,
        user_id=user_id,
        is_demo=False,
        enforce_auth_on_demo_readonly=True,
    )
    return jsonify({"success": True, "plant": plant.to_dict()}), 201


@plants_bp.put("/<int:plant_id>")
def put_plant(plant_id: int):
    user_id = get_request_user_id()
    payload = request.get_json(silent=True)
    if payload is None:
        raise ValidationError("Request body must be valid JSON.")
    plant = update_plant(plant_id, payload, user_id=user_id, personal_only=False)
    return jsonify({"success": True, "plant": plant.to_dict()}), 200


@plants_bp.delete("/<int:plant_id>")
def remove_plant(plant_id: int):
    user_id = get_request_user_id()
    deleted_id = delete_plant(plant_id, user_id=user_id, personal_only=False)
    return (
        jsonify(
            {
                "success": True,
                "message": f"Plant {deleted_id} deleted successfully.",
                "deleted_id": deleted_id,
            }
        ),
        200,
    )
