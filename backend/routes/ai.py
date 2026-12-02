from flask import Blueprint, jsonify, request

from services.garden_scope import get_request_user_id
from services.plant_ai_service import PlantAIService
from services.validation import ValidationError, parse_int_in_range, require_json_dict

ai_bp = Blueprint("ai", __name__, url_prefix="/ai")


def _get_ai_service() -> PlantAIService:
    return PlantAIService()


@ai_bp.get("/health")
def ai_health():
    status = _get_ai_service().groq_service.get_health_status()
    return jsonify({"success": True, **status}), 200


@ai_bp.post("/chat")
def ai_chat():
    raw = request.get_json(silent=True)
    data = require_json_dict(raw)

    raw_plant_id = data.get("plant_id")
    plant_id = (
        parse_int_in_range(raw_plant_id, "plant_id", minimum=1)
        if raw_plant_id is not None
        else None
    )
    user_id = get_request_user_id()
    result = _get_ai_service().chat(
        message=data.get("message"),
        history=data.get("history"),
        plant_id=plant_id,
        user_id=user_id,
    )
    return jsonify({"success": True, **result}), 200


@ai_bp.post("/plants/<int:plant_id>/analyze")
def ai_analyze_plant(plant_id: int):
    raw = request.get_json(silent=True)
    if raw is None:
        data = {}
    elif isinstance(raw, dict):
        data = raw
    else:
        raise ValidationError("Request body must be a JSON object.")

    focus_question = data.get("question")
    if focus_question is not None:
        if not isinstance(focus_question, str):
            raise ValidationError("Field 'question' must be a string.")
        focus_question = focus_question.strip()
        if len(focus_question) > 500:
            raise ValidationError("Field 'question' exceeds 500 characters.")
        if not focus_question:
            focus_question = None

    user_id = get_request_user_id()
    result = _get_ai_service().analyze_plant(
        plant_id=plant_id, focus_question=focus_question, user_id=user_id
    )
    return jsonify({"success": True, **result}), 200


@ai_bp.post("/plants/<int:plant_id>/explain-decision")
def ai_explain_decision(plant_id: int):
    raw = request.get_json(silent=True)
    if raw is None:
        data = {}
    elif isinstance(raw, dict):
        data = raw
    else:
        raise ValidationError("Request body must be a JSON object.")

    agent_type = data.get("agent_type")
    if agent_type is not None and not isinstance(agent_type, str):
        raise ValidationError("Field 'agent_type' must be a string.")

    user_id = get_request_user_id()
    result = _get_ai_service().explain_decision(
        plant_id=plant_id, agent_type=agent_type, user_id=user_id
    )
    return jsonify({"success": True, **result}), 200
