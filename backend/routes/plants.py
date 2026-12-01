from flask import Blueprint, jsonify, request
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
    status = request.args.get("status")
    search = request.args.get("search")
    plants = list_plants(status=status, search=search)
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
    plant = get_plant_or_404(plant_id)
    return jsonify({"success": True, "plant": plant.to_dict()}), 200


@plants_bp.post("")
def post_plant():
    payload = request.get_json(silent=True)
    if payload is None:
        raise ValidationError("Request body must be valid JSON.")
    plant = create_plant(payload)
    return jsonify({"success": True, "plant": plant.to_dict()}), 201


@plants_bp.put("/<int:plant_id>")
def put_plant(plant_id: int):
    payload = request.get_json(silent=True)
    if payload is None:
        raise ValidationError("Request body must be valid JSON.")
    plant = update_plant(plant_id, payload)
    return jsonify({"success": True, "plant": plant.to_dict()}), 200


@plants_bp.delete("/<int:plant_id>")
def remove_plant(plant_id: int):
    deleted_id = delete_plant(plant_id)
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
