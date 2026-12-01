from datetime import datetime, timezone
from typing import Any

from agent.agent_memory import (
    load_internal_state,
    save_decision_record,
    save_internal_state,
)
from agent.model_based_agent import ModelBasedReflexAgent
from agent.simple_reflex_agent import SimpleReflexAgent
from database.db import db
from models.alert import Alert
from models.care_action import CareAction
from models.plant import Plant
from models.sensor_reading import SensorReading
from services.validation import ValidationError, derive_plant_status

VALID_ACTIONS = {"water", "maintain", "hold", "inspect"}


class DecisionEngine:
    """Shared orchestrator that invokes agents, validates outputs, and persists care actions."""

    def __init__(self, prediction_horizon: int = 3, watering_gain: float = 25.0):
        self.simple_agent = SimpleReflexAgent()
        self.model_agent = ModelBasedReflexAgent(
            prediction_horizon=prediction_horizon,
            watering_gain=watering_gain,
        )
        self.watering_gain = float(watering_gain)
        # Prevents duplicate watering within the same simulation hour per (scope, agent_type, plant_id)
        self._watered_in_hour: set[tuple[str, str, int, int]] = set()

    def validate_decision(self, decision: dict[str, Any]) -> dict[str, Any]:
        if not isinstance(decision, dict):
            raise ValidationError("Agent returned invalid decision structure.", status_code=500)
        action = decision.get("action")
        if action not in VALID_ACTIONS:
            raise ValidationError(f"Agent produced unsupported action '{action}'.", status_code=500)
        confidence = decision.get("confidence")
        if not isinstance(confidence, (int, float)) or confidence < 0 or confidence > 1:
            raise ValidationError("Agent confidence must be between 0.0 and 1.0.", status_code=500)
        if not decision.get("reason"):
            raise ValidationError("Agent decision must include a reason.", status_code=500)
        return decision

    def evaluate_observation(
        self,
        agent_type: str,
        observation: dict[str, Any],
        internal_state: dict[str, Any] | None = None,
        simulation_id: str | None = None,
        hour_step: int | None = None,
    ) -> tuple[dict[str, Any], dict[str, Any] | None]:
        """Run the specified agent on an observation without side effects."""
        if agent_type == "simple_reflex":
            decision = self.simple_agent.decide(observation)
            updated_state = None
        elif agent_type == "model_based":
            decision, updated_state = self.model_agent.decide(
                observation, internal_state=internal_state
            )
        else:
            raise ValidationError(
                f"Unknown agent_type '{agent_type}'. Must be 'simple_reflex' or 'model_based'."
            )

        self.validate_decision(decision)

        plant_id = observation.get("plant_id")
        duplicate_prevented = False
        if (
            decision["action"] == "water"
            and simulation_id is not None
            and hour_step is not None
            and plant_id is not None
        ):
            key = (simulation_id, agent_type, int(plant_id), int(hour_step))
            if key in self._watered_in_hour:
                decision = {
                    **decision,
                    "action": "maintain",
                    "duplicate_watering_prevented": True,
                    "reason": (
                        f"Duplicate watering prevented for plant {plant_id} at hour {hour_step}. "
                        f"Original reason: {decision['reason']}"
                    ),
                }
                duplicate_prevented = True
            else:
                self._watered_in_hour.add(key)

        if not duplicate_prevented and "duplicate_watering_prevented" not in decision:
            decision["duplicate_watering_prevented"] = False

        return decision, updated_state

    def analyze_plant(
        self,
        plant_id: int,
        agent_type: str,
        payload: dict[str, Any] | None = None,
    ) -> dict[str, Any]:
        """Analyze a stored plant via the requested agent and persist memory/decision/action."""
        plant = db.session.get(Plant, plant_id)
        if plant is None:
            raise ValidationError(f"Plant with id {plant_id} not found.", status_code=404)

        data = payload if isinstance(payload, dict) else {}
        apply_action = bool(data.get("apply_action", False))
        hour_step = data.get("hour_step")
        simulation_id = data.get("simulation_id")

        latest_reading = (
            SensorReading.query.filter_by(plant_id=plant_id)
            .order_by(SensorReading.recorded_at.desc(), SensorReading.id.desc())
            .first()
        )

        observation = {
            "plant_id": plant.id,
            "moisture": data.get("moisture", plant.moisture),
            "target_moisture_min": plant.target_moisture_min,
            "target_moisture_max": plant.target_moisture_max,
            "temperature": data.get(
                "temperature",
                latest_reading.temperature if latest_reading else plant.temperature,
            ),
            "light_level": data.get(
                "light_level",
                latest_reading.light_level if latest_reading else plant.light_hours,
            ),
            "rain_occurred": bool(data.get("rain_occurred", False)),
            "rain_gain": float(data.get("rain_gain", 0.0)),
            "watered_since_last": bool(data.get("watered_since_last", False)),
            "watering_gain": float(data.get("watering_gain", 0.0)),
            "recorded_at": data.get("recorded_at")
            or datetime.now(timezone.utc).isoformat(),
        }

        prior_state = (
            load_internal_state(plant_id, agent_type="model_based")
            if agent_type == "model_based"
            else None
        )

        decision, updated_state = self.evaluate_observation(
            agent_type=agent_type,
            observation=observation,
            internal_state=prior_state,
            simulation_id=simulation_id,
            hour_step=hour_step,
        )

        decision_mem = save_decision_record(
            plant_id=plant_id,
            decision=decision,
            hour_step=hour_step,
            simulation_id=simulation_id,
            commit=False,
        )

        if agent_type == "model_based" and updated_state is not None:
            save_internal_state(
                plant_id=plant_id,
                state_data=updated_state,
                agent_type="model_based",
                commit=False,
            )

        care_action_dict = None
        if apply_action and decision["action"] == "water":
            moisture_before = plant.moisture
            moisture_after = round(min(100.0, moisture_before + self.watering_gain), 2)
            plant.moisture = moisture_after
            plant.last_watered = datetime.now(timezone.utc)
            plant.status = derive_plant_status(
                moisture_after, plant.target_moisture_min, plant.target_moisture_max
            )
            if moisture_after >= plant.target_moisture_min:
                open_alerts = Alert.query.filter_by(
                    plant_id=plant.id, alert_type="low_moisture", is_resolved=False
                ).all()
                for alert in open_alerts:
                    alert.is_resolved = True

            action_record = CareAction(
                plant_id=plant.id,
                action_type="water",
                description=f"[{agent_type}] {decision['reason']}",
                moisture_before=moisture_before,
                moisture_after=moisture_after,
                source=f"agent_{agent_type}",
            )
            db.session.add(action_record)
            db.session.flush()
            care_action_dict = action_record.to_dict()

        db.session.commit()

        return {
            "plant": plant.to_dict(),
            "decision": decision,
            "memory_id": decision_mem.id,
            "internal_state": updated_state,
            "care_action": care_action_dict,
        }
