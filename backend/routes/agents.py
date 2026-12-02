from flask import Blueprint, jsonify, request

from agent.agent_memory import (
    get_evaluation_record_by_id,
    get_plant_decisions,
    get_plant_memories,
)
from agent.decision_engine import DecisionEngine
from agent.evaluation import compare_agents
from database.db import db
from models.plant import Plant
from services.garden_scope import (
    get_plant_for_read_scope,
    get_request_user_id,
    require_legacy_mutation_allowed,
)
from services.validation import ValidationError, parse_int_in_range

agents_bp = Blueprint("agents", __name__, url_prefix="/agents")


@agents_bp.post("/simple-reflex/analyze/<int:plant_id>")
def analyze_simple_reflex(plant_id: int):
    user_id = get_request_user_id()
    require_legacy_mutation_allowed(db.session.get(Plant, plant_id), user_id)
    payload = request.get_json(silent=True) or {}
    engine = DecisionEngine()
    result = engine.analyze_plant(plant_id, agent_type="simple_reflex", payload=payload)
    return jsonify({"success": True, **result}), 200


@agents_bp.post("/model-based/analyze/<int:plant_id>")
def analyze_model_based(plant_id: int):
    user_id = get_request_user_id()
    require_legacy_mutation_allowed(db.session.get(Plant, plant_id), user_id)
    payload = request.get_json(silent=True) or {}
    horizon = parse_int_in_range(
        payload.get("prediction_horizon", 3), "prediction_horizon", minimum=1, maximum=24
    )
    engine = DecisionEngine(prediction_horizon=horizon)
    result = engine.analyze_plant(plant_id, agent_type="model_based", payload=payload)
    return jsonify({"success": True, **result}), 200


@agents_bp.post("/compare")
def compare_agents_endpoint():
    user_id = get_request_user_id()
    payload = request.get_json(silent=True) or {}
    result = compare_agents(payload, user_id=user_id)
    return jsonify({"success": True, **result}), 200


@agents_bp.get("/decisions/<int:plant_id>")
def get_decisions(plant_id: int):
    user_id = get_request_user_id()
    get_plant_for_read_scope(plant_id, user_id=user_id, allow_demo=True)
    agent_type = request.args.get("agent_type")
    if agent_type is not None and agent_type not in ("simple_reflex", "model_based"):
        raise ValidationError(
            "Query parameter 'agent_type' must be 'simple_reflex' or 'model_based'."
        )
    raw_limit = request.args.get("limit")
    limit = (
        parse_int_in_range(raw_limit, "limit", minimum=1, maximum=200)
        if raw_limit is not None
        else 50
    )
    decisions = get_plant_decisions(plant_id, agent_type=agent_type, limit=limit)
    return (
        jsonify(
            {
                "success": True,
                "plant_id": plant_id,
                "decisions": decisions,
                "count": len(decisions),
            }
        ),
        200,
    )


@agents_bp.get("/memory/<int:plant_id>")
def get_memory(plant_id: int):
    user_id = get_request_user_id()
    get_plant_for_read_scope(plant_id, user_id=user_id, allow_demo=True)
    memory_type = request.args.get("memory_type")
    raw_limit = request.args.get("limit")
    limit = (
        parse_int_in_range(raw_limit, "limit", minimum=1, maximum=200)
        if raw_limit is not None
        else 50
    )
    memories = get_plant_memories(plant_id, memory_type=memory_type, limit=limit)
    return (
        jsonify(
            {
                "success": True,
                "plant_id": plant_id,
                "memories": memories,
                "count": len(memories),
            }
        ),
        200,
    )


@agents_bp.get("/evaluation/<evaluation_id>")
def get_evaluation(evaluation_id: str):
    user_id = get_request_user_id()
    row = get_evaluation_record_by_id(evaluation_id)
    if row is None or not isinstance(row.memory_data, dict):
        raise ValidationError(
            f"Evaluation '{evaluation_id}' not found.", status_code=404
        )
    get_plant_for_read_scope(row.plant_id, user_id=user_id, allow_demo=True)
    return jsonify({"success": True, **row.memory_data}), 200
