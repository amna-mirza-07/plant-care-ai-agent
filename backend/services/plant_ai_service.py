import json
from typing import Any

from agent.agent_memory import load_internal_state
from agent.model_based_agent import ModelBasedReflexAgent
from agent.simple_reflex_agent import SimpleReflexAgent
from database.db import db
from models.agent_memory import AgentMemory
from models.alert import Alert
from models.care_action import CareAction
from models.plant import Plant
from models.sensor_reading import SensorReading
from services.garden_scope import apply_plant_scope_filter, get_plant_for_read_scope
from services.groq_service import GroqService, GroqServiceError
from services.validation import ValidationError

AUTHORITATIVE_DISCLAIMER = (
    "These tips are based on your plant's saved soil checks and care notes. "
    "Suggestions never water your plants automatically."
)

MAX_CHAT_MESSAGE_CHARS = 1000
MAX_HISTORY_ITEMS = 10


class PlantAIService:
    """Grounded AI explanation and chat service backed by Groq with deterministic fallback."""

    def __init__(self, groq_service: GroqService | None = None):
        self.groq_service = groq_service or GroqService()
        self._simple_agent = SimpleReflexAgent()
        self._model_agent = ModelBasedReflexAgent()

    @staticmethod
    def validate_structured_response(payload: dict[str, Any]) -> dict[str, Any]:
        required = (
            "answer",
            "plant_context",
            "recommendations",
            "agent_summary",
            "disclaimer",
        )
        for key in required:
            if key not in payload:
                raise ValidationError(
                    f"Structured AI response missing field '{key}'.", status_code=500
                )

        if not isinstance(payload["answer"], str) or not payload["answer"].strip():
            raise ValidationError("AI response 'answer' must be a non-empty string.", status_code=500)
        if not isinstance(payload["plant_context"], dict):
            raise ValidationError("AI response 'plant_context' must be an object.", status_code=500)
        if not isinstance(payload["recommendations"], list):
            raise ValidationError("AI response 'recommendations' must be a list.", status_code=500)
        if not isinstance(payload["agent_summary"], dict):
            raise ValidationError("AI response 'agent_summary' must be an object.", status_code=500)
        if not isinstance(payload["disclaimer"], str) or not payload["disclaimer"].strip():
            raise ValidationError("AI response 'disclaimer' must be a non-empty string.", status_code=500)

        cleaned_recs = [
            str(r).strip() for r in payload["recommendations"] if str(r).strip()
        ]
        if not cleaned_recs:
            cleaned_recs = ["Continue monitoring soil moisture and ambient light levels."]

        return {
            **payload,
            "answer": payload["answer"].strip(),
            "recommendations": cleaned_recs[:6],
        }

    def _build_plant_context(
        self, plant_id: int, user_id: int | None = None
    ) -> dict[str, Any]:
        plant = get_plant_for_read_scope(
            plant_id, user_id=user_id, allow_demo=True
        )

        readings = (
            SensorReading.query.filter_by(plant_id=plant_id)
            .order_by(SensorReading.recorded_at.desc(), SensorReading.id.desc())
            .limit(6)
            .all()
        )
        actions = (
            CareAction.query.filter_by(plant_id=plant_id)
            .order_by(CareAction.created_at.desc(), CareAction.id.desc())
            .limit(5)
            .all()
        )
        alerts = (
            Alert.query.filter_by(plant_id=plant_id)
            .order_by(Alert.is_resolved.asc(), Alert.created_at.desc())
            .limit(5)
            .all()
        )

        latest_simple_mem = (
            AgentMemory.query.filter_by(
                plant_id=plant_id, memory_type="simple_reflex_decision"
            )
            .order_by(AgentMemory.created_at.desc(), AgentMemory.id.desc())
            .first()
        )
        latest_model_mem = (
            AgentMemory.query.filter_by(
                plant_id=plant_id, memory_type="model_based_decision"
            )
            .order_by(AgentMemory.created_at.desc(), AgentMemory.id.desc())
            .first()
        )
        sim_mem = (
            AgentMemory.query.filter(
                AgentMemory.plant_id == plant_id,
                AgentMemory.memory_type.in_(["simulation_summary", "simulation_session"]),
            )
            .order_by(AgentMemory.created_at.desc(), AgentMemory.id.desc())
            .first()
        )

        # Read-only evaluation if no stored decision exists yet (never alters DB or overrides stored decisions)
        current_obs = {
            "plant_id": plant.id,
            "moisture": plant.moisture,
            "target_moisture_min": plant.target_moisture_min,
            "target_moisture_max": plant.target_moisture_max,
            "temperature": readings[0].temperature if readings else plant.temperature,
            "light_level": readings[0].light_level if readings else plant.light_hours,
        }
        simple_decision = (
            dict(latest_simple_mem.memory_data)
            if latest_simple_mem and isinstance(latest_simple_mem.memory_data, dict)
            else self._simple_agent.decide(current_obs)
        )
        stored_model_state = load_internal_state(plant_id, "model_based")
        if latest_model_mem and isinstance(latest_model_mem.memory_data, dict):
            model_decision = dict(latest_model_mem.memory_data)
        else:
            model_decision, _ = self._model_agent.decide(
                current_obs, internal_state=stored_model_state
            )

        sim_summary = None
        if sim_mem and isinstance(sim_mem.memory_data, dict):
            sim_summary = {
                "simulation_id": sim_mem.memory_data.get("simulation_id"),
                "status": sim_mem.memory_data.get("status"),
                "current_step": sim_mem.memory_data.get("current_step"),
                "duration_hours": sim_mem.memory_data.get("duration_hours"),
                "seed": sim_mem.memory_data.get("seed"),
            }

        return {
            "plant": plant.to_dict(),
            "recent_sensor_readings": [r.to_dict() for r in readings],
            "recent_care_actions": [a.to_dict() for a in actions],
            "alerts": [a.to_dict() for a in alerts],
            "simple_reflex_decision": simple_decision,
            "model_based_decision": model_decision,
            "model_based_internal_state": (
                {
                    "moisture_loss_rate": stored_model_state.get("moisture_loss_rate"),
                    "moisture_history": stored_model_state.get("moisture_history", []),
                    "last_update_timestamp": stored_model_state.get(
                        "last_update_timestamp"
                    ),
                }
                if stored_model_state
                else None
            ),
            "simulation_history_summary": sim_summary,
        }

    def _build_greenhouse_context(
        self, user_id: int | None = None
    ) -> dict[str, Any]:
        include_demo = user_id is None
        plants = (
            apply_plant_scope_filter(
                Plant.query, user_id=user_id, include_demo=include_demo
            )
            .order_by(Plant.id.asc())
            .all()
        )
        open_alerts = apply_plant_scope_filter(
            Alert.query.join(Plant).filter(Alert.is_resolved.is_(False)),
            user_id=user_id,
            include_demo=include_demo,
        ).all()
        recent_actions = (
            apply_plant_scope_filter(
                CareAction.query.join(Plant),
                user_id=user_id,
                include_demo=include_demo,
            )
            .order_by(CareAction.created_at.desc(), CareAction.id.desc())
            .limit(5)
            .all()
        )
        avg_moisture = (
            round(sum(p.moisture for p in plants) / len(plants), 2) if plants else 0.0
        )

        plant_summaries = []
        agent_overview = []
        for p in plants:
            plant_summaries.append(
                {
                    "id": p.id,
                    "name": p.name,
                    "location": p.location,
                    "environment": p.environment,
                    "soil_condition": p.soil_condition,
                    "plant_condition": p.plant_condition,
                    "moisture": p.moisture,
                    "target_range": [p.target_moisture_min, p.target_moisture_max],
                    "status": p.status,
                    "temperature_known": bool(p.temperature_known),
                    "temperature": p.temperature if p.temperature_known else None,
                    "light_hours": p.light_hours,
                }
            )
            sr = self._simple_agent.decide(
                {
                    "plant_id": p.id,
                    "moisture": p.moisture,
                    "target_moisture_min": p.target_moisture_min,
                    "target_moisture_max": p.target_moisture_max,
                    "temperature": p.temperature,
                    "light_level": p.light_hours,
                }
            )
            agent_overview.append(
                {
                    "plant_id": p.id,
                    "plant_name": p.name,
                    "simple_reflex_action": sr["action"],
                }
            )

        return {
            "scope": "greenhouse",
            "total_plants": len(plants),
            "average_moisture": avg_moisture,
            "open_alerts_count": len(open_alerts),
            "open_alerts": [a.to_dict() for a in open_alerts],
            "plants": plant_summaries,
            "recent_care_actions": [a.to_dict() for a in recent_actions],
            "agent_overview": agent_overview,
        }

    @staticmethod
    def _build_agent_summary(context: dict[str, Any]) -> dict[str, Any]:
        if context.get("scope") == "greenhouse":
            return {
                "authoritative_source": "python_agents",
                "plants_checked": context.get("total_plants", 0),
                "overview": context.get("agent_overview", []),
            }

        sr = context["simple_reflex_decision"]
        mb = context["model_based_decision"]
        return {
            "authoritative_source": "python_agents",
            "simple_reflex": {
                "action": sr.get("action"),
                "reason": sr.get("reason"),
                "observed_moisture": sr.get("observed_moisture"),
                "confidence": sr.get("confidence"),
            },
            "model_based": {
                "action": mb.get("action"),
                "reason": mb.get("reason"),
                "observed_moisture": mb.get("observed_moisture"),
                "predicted_moisture": mb.get("predicted_moisture"),
                "estimated_loss_rate": mb.get("estimated_loss_rate"),
                "prediction_horizon": mb.get("prediction_horizon"),
                "confidence": mb.get("confidence"),
            },
        }

    @staticmethod
    def _fallback_recommendations(context: dict[str, Any]) -> list[str]:
        if context.get("scope") == "greenhouse":
            recs = []
            for p in context.get("plants", []):
                t_min, t_max = p["target_range"]
                if p["moisture"] < t_min:
                    recs.append(
                        f"Give {p['name']} some water — the soil is at {p['moisture']}% (likes {t_min}% or higher)."
                    )
                elif p["moisture"] > t_max:
                    recs.append(
                        f"Hold off on watering {p['name']} for now — the soil is already plenty damp ({p['moisture']}%)."
                    )
            if not recs:
                recs.append("All of your plants have plenty of moisture right now.")
            return recs

        p = context["plant"]
        sr = context["simple_reflex_decision"]
        mb = context["model_based_decision"]
        recs: list[str] = []

        if sr.get("action") == "water" or mb.get("action") == "water":
            recs.append(
                f"Give {p['name']} a drink so the soil reaches {p['target_moisture_min']}–{p['target_moisture_max']}%."
            )
        elif p["moisture"] > p["target_moisture_max"]:
            recs.append(
                f"Wait before watering {p['name']} again until the soil dries below {p['target_moisture_max']}%."
            )
        else:
            recs.append(
                f"Keep doing what you're doing for {p['name']} — the soil ({p['moisture']}%) feels just right."
            )

        if mb.get("predicted_moisture") is not None:
            recs.append(
                f"Check the soil again in about {mb.get('prediction_horizon', 3)} hours "
                f"(it may dry down to around {mb['predicted_moisture']}%)."
            )

        open_alerts = [a for a in context.get("alerts", []) if not a.get("is_resolved")]
        if open_alerts:
            recs.append(f"Quick reminder: {open_alerts[0]['message']}")
        else:
            temp_phrase = (
                f"around {p['temperature']}°C"
                if p.get("temperature_known") and p.get("temperature") is not None
                else "in its current spot"
            )
            recs.append(
                f"Keep {p['name']} in {p['location']} {temp_phrase} with {p.get('sunlight_exposure', 'appropriate').replace('_', ' ')}."
            )
        return recs

    def _deterministic_plant_analysis(
        self, context: dict[str, Any], focus_question: str | None = None
    ) -> dict[str, Any]:
        p = context["plant"]
        sr = context["simple_reflex_decision"]
        mb = context["model_based_decision"]
        open_alerts = [a for a in context.get("alerts", []) if not a.get("is_resolved")]

        if p["moisture"] < p["target_moisture_min"]:
            condition_summary = (
                f"{p['name']} in {p['location']} is getting dry — check whether watering is needed "
                f"(estimated soil level {p['moisture']}% vs {p['target_moisture_min']}–{p['target_moisture_max']}% comfort range)."
            )
            risk_note = "If the soil feels dry below the surface, watering soon can prevent leaf droop."
        elif p["moisture"] > p["target_moisture_max"]:
            condition_summary = (
                f"{p['name']} in {p['location']} already appears plenty wet (reported/estimated {p['moisture']}%), "
                f"above its {p['target_moisture_min']}–{p['target_moisture_max']}% comfort range."
            )
            risk_note = "Watering again too soon can leave the roots sitting in soggy soil."
        else:
            temp_detail = (
                f", temperature entered as {p['temperature']}°C"
                if p.get("temperature_known") and p.get("temperature") is not None
                else ", temperature not entered"
            )
            condition_summary = (
                f"{p['name']} in {p['location']} looks steady! Soil check status is {p.get('soil_condition', 'not_checked').replace('_', ' ')} "
                f"(estimated {p['moisture']}% vs {p['target_moisture_min']}–{p['target_moisture_max']}% range{temp_detail})."
            )
            risk_note = (
                f"Estimate only (not a measurement): over the next {mb.get('prediction_horizon', 3)} hours, soil wetness may trend near {mb.get('predicted_moisture')}%"
                if mb.get("predicted_moisture") is not None
                else "No watering problems expected right now."
            )

        alert_note = (
            f" Reminder: {open_alerts[0]['message']}"
            if open_alerts
            else " Everything looks calm with no open reminders."
        )
        next_step = (
            "give it a drink soon"
            if mb.get("action") == "water" or sr.get("action") == "water"
            else "hold off on watering"
            if mb.get("action") == "hold" or sr.get("action") == "hold"
            else "keep your current routine"
        )
        agent_note = f" Overall care suggestion: {next_step}."
        prefix = f"About your question ('{focus_question}'): " if focus_question else ""

        return {
            "answer": f"{prefix}{condition_summary} {risk_note}.{alert_note}{agent_note}".replace("..", "."),
            "recommendations": self._fallback_recommendations(context),
        }

    def _deterministic_decision_explanation(
        self, context: dict[str, Any], agent_type: str | None = None
    ) -> dict[str, Any]:
        p = context["plant"]
        sr = context["simple_reflex_decision"]
        mb = context["model_based_decision"]

        def _action_phrase(action: str | None) -> str:
            if action == "water":
                return "watering soon"
            if action == "hold":
                return "waiting before watering"
            return "keeping things as they are"

        parts = [
            f"Here is why we suggested this for {p['name']} (soil is currently {p['moisture']}% damp, happy range {p['target_moisture_min']}–{p['target_moisture_max']}%):"
        ]
        if agent_type in (None, "simple_reflex"):
            parts.append(
                f"Checking today's soil wetness points to {_action_phrase(sr.get('action'))}: {sr.get('reason')}"
            )
        if agent_type in (None, "model_based"):
            parts.append(
                f"Looking at how fast the soil has been drying (about {mb.get('estimated_loss_rate')}% per hour, heading toward {mb.get('predicted_moisture')}% in {mb.get('prediction_horizon', 3)} hours) points to {_action_phrase(mb.get('action'))}."
            )

        return {
            "answer": " ".join(parts),
            "recommendations": self._fallback_recommendations(context),
        }

    def _deterministic_chat_answer(
        self, message: str, context: dict[str, Any]
    ) -> dict[str, Any]:
        if context.get("scope") == "greenhouse":
            needy = [
                p for p in context.get("plants", []) if p["status"] != "Healthy"
            ]
            if needy:
                needy_text = "; ".join(
                    f"{p['name']} ({p['moisture']}% damp)" for p in needy
                )
                answer = (
                    f"Out of your {context['total_plants']} plants (average soil wetness {context['average_moisture']}%), "
                    f"these ones could use a look today: {needy_text}."
                )
            else:
                answer = (
                    f"All {context['total_plants']} of your plants are doing great right now, "
                    f"with an average soil wetness of {context['average_moisture']}%."
                )
            return {
                "answer": answer,
                "recommendations": self._fallback_recommendations(context),
            }

        return self._deterministic_plant_analysis(context, focus_question=message)

    def _call_groq_for_context(
        self,
        task_instruction: str,
        context: dict[str, Any],
        history: list[dict[str, str]] | None = None,
    ) -> tuple[dict[str, Any] | None, str | None]:
        system_prompt = (
            "You are a warm, friendly Plant Helper talking to an everyday beginner gardener. "
            "Use simple, clear, everyday English — avoid technical, AI, or database jargon "
            "(never say 'Simple Reflex', 'Model-Based', 'telemetry', 'SQLite', 'hypoxia', or 'authoritative agent'). "
            "ONLY state facts, observations, plant names, reminders, and care status present in the provided JSON context. "
            "Clearly separate user-reported facts from estimates, say when something is an estimate (never present estimated soil wetness as a real sensor measurement), "
            "treat temperature as unknown whenever temperature_known is false, frame watering guidance as checking the soil before watering, "
            "never claim a photo was visually analyzed unless visual observations are explicitly included, and NEVER claim a plant was watered if it was not. "
            "Respond strictly as a JSON object with keys: "
            '"answer" (string, friendly and easy to follow) and "recommendations" (array of 2 to 4 short, practical tips).'
        )
        messages: list[dict[str, str]] = [{"role": "system", "content": system_prompt}]
        if history:
            messages.extend(history)
        messages.append(
            {
                "role": "user",
                "content": (
                    f"{task_instruction}\n\n"
                    f"GROUNDED_CONTEXT_JSON:\n{json.dumps(context, default=str)}"
                ),
            }
        )

        try:
            parsed = self.groq_service.generate_json(
                messages=messages,
                required_keys=("answer", "recommendations"),
            )
            if not isinstance(parsed.get("answer"), str) or not parsed["answer"].strip():
                raise GroqServiceError(
                    "AI provider returned invalid answer text.",
                    code="malformed_json",
                    status_code=502,
                )
            if not isinstance(parsed.get("recommendations"), list):
                raise GroqServiceError(
                    "AI provider returned invalid recommendations list.",
                    code="malformed_json",
                    status_code=502,
                )
            return parsed, None
        except GroqServiceError as exc:
            return None, exc.code

    def analyze_plant(
        self,
        plant_id: int,
        focus_question: str | None = None,
        user_id: int | None = None,
    ) -> dict[str, Any]:
        context = self._build_plant_context(plant_id, user_id=user_id)
        instruction = (
            "Explain this plant's current condition, why it may need attention, "
            "recommended care actions, potential risks, and how both Python agents evaluated it."
        )
        if focus_question:
            instruction += f" Address this user question: {focus_question}"

        llm_result, fallback_reason = self._call_groq_for_context(instruction, context)
        if llm_result is None:
            core = self._deterministic_plant_analysis(context, focus_question=focus_question)
            mode = "fallback"
        else:
            core = llm_result
            mode = "groq"

        return self.validate_structured_response(
            {
                "answer": core["answer"],
                "plant_context": {
                    "plant": context["plant"],
                    "recent_sensor_readings": context["recent_sensor_readings"],
                    "alerts": context["alerts"],
                    "recent_care_actions": context["recent_care_actions"],
                },
                "recommendations": core["recommendations"],
                "agent_summary": self._build_agent_summary(context),
                "disclaimer": AUTHORITATIVE_DISCLAIMER,
                "mode": mode,
                "model": self.groq_service.model if mode == "groq" else None,
                "fallback_reason": fallback_reason,
            }
        )

    def explain_decision(
        self,
        plant_id: int,
        agent_type: str | None = None,
        user_id: int | None = None,
    ) -> dict[str, Any]:
        if agent_type is not None and agent_type not in ("simple_reflex", "model_based"):
            raise ValidationError(
                "Field 'agent_type' must be 'simple_reflex' or 'model_based'."
            )

        context = self._build_plant_context(plant_id, user_id=user_id)
        target_label = (
            agent_type.replace("_", " ")
            if agent_type
            else "Simple Reflex and Model-Based Reflex"
        )
        instruction = (
            f"Explain why the {target_label} agent(s) chose their decisions using the "
            "actual moisture, target range, sensor history, and internal model state."
        )

        llm_result, fallback_reason = self._call_groq_for_context(instruction, context)
        if llm_result is None:
            core = self._deterministic_decision_explanation(
                context, agent_type=agent_type
            )
            mode = "fallback"
        else:
            core = llm_result
            mode = "groq"

        return self.validate_structured_response(
            {
                "answer": core["answer"],
                "plant_context": {
                    "plant": context["plant"],
                    "recent_sensor_readings": context["recent_sensor_readings"],
                    "model_based_internal_state": context["model_based_internal_state"],
                    "simulation_history_summary": context["simulation_history_summary"],
                },
                "recommendations": core["recommendations"],
                "agent_summary": self._build_agent_summary(context),
                "disclaimer": AUTHORITATIVE_DISCLAIMER,
                "mode": mode,
                "model": self.groq_service.model if mode == "groq" else None,
                "fallback_reason": fallback_reason,
            }
        )

    def chat(
        self,
        message: str,
        history: list[dict[str, Any]] | None = None,
        plant_id: int | None = None,
        user_id: int | None = None,
    ) -> dict[str, Any]:
        if not isinstance(message, str) or not message.strip():
            raise ValidationError("Field 'message' must be a non-empty string.")
        clean_message = message.strip()
        if len(clean_message) > MAX_CHAT_MESSAGE_CHARS:
            raise ValidationError(
                f"Field 'message' exceeds maximum length of {MAX_CHAT_MESSAGE_CHARS} characters."
            )

        validated_history: list[dict[str, str]] = []
        if history is not None:
            if not isinstance(history, list):
                raise ValidationError("Field 'history' must be a list of messages.")
            if len(history) > MAX_HISTORY_ITEMS:
                raise ValidationError(
                    f"Field 'history' cannot exceed {MAX_HISTORY_ITEMS} messages."
                )
            for idx, item in enumerate(history):
                if not isinstance(item, dict):
                    raise ValidationError(
                        f"History item at index {idx} must be an object."
                    )
                role = item.get("role")
                content = item.get("content")
                if role not in ("user", "assistant"):
                    raise ValidationError(
                        f"History item {idx} role must be 'user' or 'assistant'."
                    )
                if not isinstance(content, str) or not content.strip():
                    raise ValidationError(
                        f"History item {idx} content must be a non-empty string."
                    )
                if len(content) > MAX_CHAT_MESSAGE_CHARS:
                    raise ValidationError(
                        f"History item {idx} exceeds {MAX_CHAT_MESSAGE_CHARS} characters."
                    )
                validated_history.append(
                    {"role": role, "content": content.strip()}
                )

        if plant_id is not None:
            context = self._build_plant_context(plant_id, user_id=user_id)
            public_context = {
                "scope": "plant",
                "plant": context["plant"],
                "recent_sensor_readings": context["recent_sensor_readings"],
                "alerts": context["alerts"],
            }
        else:
            context = self._build_greenhouse_context(user_id=user_id)
            public_context = {
                "scope": "greenhouse",
                "total_plants": context["total_plants"],
                "average_moisture": context["average_moisture"],
                "open_alerts_count": context["open_alerts_count"],
                "plants": context["plants"],
            }

        instruction = f"Answer the user's plant care question: {clean_message}"
        llm_result, fallback_reason = self._call_groq_for_context(
            instruction, context, history=validated_history
        )
        if llm_result is None:
            core = self._deterministic_chat_answer(clean_message, context)
            mode = "fallback"
        else:
            core = llm_result
            mode = "groq"

        return self.validate_structured_response(
            {
                "answer": core["answer"],
                "plant_context": public_context,
                "recommendations": core["recommendations"],
                "agent_summary": self._build_agent_summary(context),
                "disclaimer": AUTHORITATIVE_DISCLAIMER,
                "mode": mode,
                "model": self.groq_service.model if mode == "groq" else None,
                "fallback_reason": fallback_reason,
            }
        )
