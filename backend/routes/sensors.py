from flask import Blueprint, jsonify, request
from services.plant_service import create_sensor_reading, list_sensor_readings
from services.validation import ValidationError, parse_int_in_range

sensors_bp = Blueprint("sensors", __name__, url_prefix="/sensors")


@sensors_bp.get("/<int:plant_id>")
def get_sensors(plant_id: int):
    raw_limit = request.args.get("limit")
    limit = (
        parse_int_in_range(raw_limit, "limit", minimum=1, maximum=500)
        if raw_limit is not None
        else 50
    )
    readings = list_sensor_readings(plant_id, limit=limit)
    return (
        jsonify(
            {
                "success": True,
                "plant_id": plant_id,
                "readings": [r.to_dict() for r in readings],
                "count": len(readings),
            }
        ),
        200,
    )


@sensors_bp.post("/<int:plant_id>")
def post_sensor_reading(plant_id: int):
    payload = request.get_json(silent=True)
    if payload is None:
        raise ValidationError("Request body must be valid JSON.")
    reading, plant = create_sensor_reading(plant_id, payload)
    return (
        jsonify(
            {
                "success": True,
                "reading": reading.to_dict(),
                "plant": plant.to_dict(),
            }
        ),
        201,
    )
