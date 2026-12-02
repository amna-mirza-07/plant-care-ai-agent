from flask import Blueprint, jsonify, request
from services.garden_scope import get_request_user_id
from services.validation import parse_int_in_range
from simulator.simulation_service import simulation_service

simulation_bp = Blueprint("simulation", __name__, url_prefix="/simulation")


@simulation_bp.post("/start")
def start_simulation():
    user_id = get_request_user_id()
    payload = request.get_json(silent=True) or {}
    data = simulation_service.start_simulation(payload, user_id=user_id)
    return jsonify({"success": True, **data}), 201


@simulation_bp.post("/step")
def step_simulation():
    user_id = get_request_user_id()
    payload = request.get_json(silent=True) or {}
    data = simulation_service.step_simulation(payload, user_id=user_id)
    return jsonify({"success": True, **data}), 200


@simulation_bp.post("/run")
def run_simulation():
    user_id = get_request_user_id()
    payload = request.get_json(silent=True) or {}
    data = simulation_service.run_simulation(payload, user_id=user_id)
    return jsonify({"success": True, **data}), 200


@simulation_bp.get("/status")
def get_simulation_status():
    user_id = get_request_user_id()
    include_seq = request.args.get("include_sequence", "false").lower() == "true"
    data = simulation_service.get_status(
        include_sequence=include_seq, user_id=user_id
    )
    return jsonify({"success": True, **data}), 200


@simulation_bp.get("/history/<int:plant_id>")
def get_simulation_history(plant_id: int):
    user_id = get_request_user_id()
    simulation_id = request.args.get("simulation_id")
    raw_limit = request.args.get("limit")
    limit = (
        parse_int_in_range(raw_limit, "limit", minimum=1, maximum=1000)
        if raw_limit is not None
        else 100
    )
    readings = simulation_service.get_history(
        plant_id=plant_id,
        simulation_id=simulation_id,
        limit=limit,
        user_id=user_id,
    )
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


@simulation_bp.post("/reset")
def reset_simulation():
    user_id = get_request_user_id()
    data = simulation_service.reset_simulation(user_id=user_id)
    return jsonify({"success": True, **data}), 200
