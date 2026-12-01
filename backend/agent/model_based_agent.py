from datetime import datetime, timezone
from typing import Any


class ModelBasedReflexAgent:
    """Stateful model-based reflex agent that tracks moisture trends and predicts future needs."""

    agent_type = "model_based"

    def __init__(
        self,
        prediction_horizon: int = 3,
        default_loss_rate: float = 5.0,
        watering_gain: float = 25.0,
    ):
        if prediction_horizon < 1 or prediction_horizon > 24:
            raise ValueError("prediction_horizon must be between 1 and 24 hours.")
        self.prediction_horizon = int(prediction_horizon)
        self.default_loss_rate = float(default_loss_rate)
        self.watering_gain = float(watering_gain)

    @staticmethod
    def _is_valid_number(value: Any) -> bool:
        return isinstance(value, (int, float)) and not isinstance(value, bool)

    @staticmethod
    def create_empty_state(plant_id: int | None = None) -> dict[str, Any]:
        return {
            "plant_id": plant_id,
            "current_moisture": None,
            "moisture_history": [],
            "loss_samples": [],
            "moisture_loss_rate": None,
            "recent_rainfall_events": [],
            "previous_watering_actions": [],
            "temperature_history": [],
            "light_history": [],
            "prediction_history": [],
            "last_update_timestamp": None,
        }

    def _estimate_loss_rate(
        self,
        loss_samples: list[float],
        temperature: float,
        light_level: float,
    ) -> tuple[float, bool]:
        if loss_samples:
            recent = loss_samples[-4:]
            avg_loss = sum(recent) / len(recent)
            return round(max(1.0, min(15.0, avg_loss)), 2), True

        # Insufficient history: use conservative baseline adjusted slightly for temp/light
        baseline = self.default_loss_rate
        if temperature >= 24.0:
            baseline += 0.6
        elif temperature <= 19.0:
            baseline -= 0.5
        if light_level >= 6.0:
            baseline += 0.4
        return round(max(1.0, min(15.0, baseline)), 2), False

    def decide(
        self,
        observation: dict[str, Any],
        internal_state: dict[str, Any] | None = None,
    ) -> tuple[dict[str, Any], dict[str, Any]]:
        """Update internal plant model from latest observation and choose predictive action."""
        plant_id = observation.get("plant_id")
        state = (
            {
                **self.create_empty_state(plant_id),
                **internal_state,
                "moisture_history": list(internal_state.get("moisture_history", [])),
                "loss_samples": list(internal_state.get("loss_samples", [])),
                "recent_rainfall_events": list(
                    internal_state.get("recent_rainfall_events", [])
                ),
                "previous_watering_actions": list(
                    internal_state.get("previous_watering_actions", [])
                ),
                "temperature_history": list(internal_state.get("temperature_history", [])),
                "light_history": list(internal_state.get("light_history", [])),
                "prediction_history": list(internal_state.get("prediction_history", [])),
            }
            if internal_state
            else self.create_empty_state(plant_id)
        )

        target_min = observation.get("target_moisture_min", 40.0)
        target_max = observation.get("target_moisture_max", 70.0)
        if (
            not self._is_valid_number(target_min)
            or not self._is_valid_number(target_max)
            or float(target_min) < 0
            or float(target_max) > 100
            or float(target_min) > float(target_max)
        ):
            target_min, target_max = 40.0, 70.0
        else:
            target_min, target_max = float(target_min), float(target_max)

        moisture = observation.get("moisture")
        if not self._is_valid_number(moisture) or float(moisture) < 0 or float(moisture) > 100:
            return (
                {
                    "action": "inspect",
                    "reason": "Missing or invalid soil moisture observation; retaining last valid model state.",
                    "observed_moisture": None,
                    "predicted_moisture": None,
                    "target_range": [round(target_min, 2), round(target_max, 2)],
                    "estimated_loss_rate": state.get("moisture_loss_rate"),
                    "prediction_horizon": self.prediction_horizon,
                    "confidence": 0.0,
                    "agent_type": self.agent_type,
                    "preventive": False,
                },
                state,
            )

        m = round(float(moisture), 2)
        temp_raw = observation.get("temperature", 22.0)
        light_raw = observation.get("light_level", observation.get("light_hours", 5.0))
        temp_val = round(float(temp_raw), 2) if self._is_valid_number(temp_raw) else 22.0
        light_val = round(float(light_raw), 2) if self._is_valid_number(light_raw) else 5.0
        timestamp = str(
            observation.get("recorded_at")
            or observation.get("timestamp")
            or datetime.now(timezone.utc).isoformat()
        )

        rain_occurred = bool(observation.get("rain_occurred", False))
        rain_gain = float(observation.get("rain_gain", 20.0 if rain_occurred else 0.0))
        watered_recently = bool(observation.get("watered_since_last", False))
        watering_gain = float(
            observation.get(
                "watering_gain", self.watering_gain if watered_recently else 0.0
            )
        )

        # Step 2 & 3: Update internal state & infer recent drying rate
        prev_moisture = state.get("current_moisture")
        if self._is_valid_number(prev_moisture):
            inferred_loss = float(prev_moisture) + (rain_gain if rain_occurred else 0.0) + (
                watering_gain if watered_recently else 0.0
            ) - m
            if 0.0 <= inferred_loss <= 20.0:
                state["loss_samples"].append(round(inferred_loss, 2))
                state["loss_samples"] = state["loss_samples"][-10:]

        if rain_occurred:
            state["recent_rainfall_events"].append(
                {"timestamp": timestamp, "rain_gain": round(rain_gain, 2)}
            )
            state["recent_rainfall_events"] = state["recent_rainfall_events"][-10:]

        if watered_recently:
            state["previous_watering_actions"].append(
                {"timestamp": timestamp, "gain": round(watering_gain, 2)}
            )
            state["previous_watering_actions"] = state["previous_watering_actions"][-10:]

        state["current_moisture"] = m
        state["moisture_history"].append(m)
        state["moisture_history"] = state["moisture_history"][-12:]
        state["temperature_history"].append(temp_val)
        state["temperature_history"] = state["temperature_history"][-12:]
        state["light_history"].append(light_val)
        state["light_history"] = state["light_history"][-12:]
        state["last_update_timestamp"] = timestamp

        loss_rate, has_sufficient_history = self._estimate_loss_rate(
            state["loss_samples"], temp_val, light_val
        )
        state["moisture_loss_rate"] = loss_rate

        # Step 4: Predict expected moisture after prediction_horizon hours
        predicted_moisture = round(
            max(0.0, min(100.0, m - (loss_rate * self.prediction_horizon))), 2
        )

        # Step 5 & 6: Select action (reactive, preventive, maintain, or hold)
        target_mid = round((target_min + target_max) / 2.0, 2)
        preventive = False
        history_note = (
            f"Estimated loss {loss_rate}%/hr from {len(state['loss_samples'])} drying sample(s)."
            if has_sufficient_history
            else f"Insufficient drying history; using baseline loss estimate {loss_rate}%/hr."
        )

        if m > target_max:
            action = "hold"
            confidence = 0.95
            reason = (
                f"Moisture ({m}%) is above target max ({target_max}%). "
                f"Projected {self.prediction_horizon}h moisture is {predicted_moisture}%; holding watering."
            )
        elif m < target_min:
            action = "water"
            confidence = 0.96 if has_sufficient_history else 0.86
            reason = (
                f"Moisture ({m}%) is already below target min ({target_min}%). "
                f"{history_note} Projected {self.prediction_horizon}h moisture: {predicted_moisture}%."
            )
        elif predicted_moisture < target_min and m <= target_mid:
            action = "water"
            preventive = True
            confidence = 0.90 if has_sufficient_history else 0.74
            reason = (
                f"Preventive watering triggered: moisture ({m}%) is still within target "
                f"({target_min}%–{target_max}%), but projected {self.prediction_horizon}h moisture "
                f"({predicted_moisture}%) will fall below {target_min}%. {history_note}"
            )
        else:
            action = "maintain"
            confidence = 0.91 if has_sufficient_history else 0.78
            reason = (
                f"Moisture ({m}%) is sufficiently moist and projected {self.prediction_horizon}h "
                f"moisture ({predicted_moisture}%) stays safe relative to target ({target_min}%–{target_max}%). "
                f"{history_note}"
            )

        state["prediction_history"].append(
            {
                "timestamp": timestamp,
                "observed_moisture": m,
                "predicted_moisture": predicted_moisture,
                "estimated_loss_rate": loss_rate,
                "action": action,
                "preventive": preventive,
            }
        )
        state["prediction_history"] = state["prediction_history"][-24:]

        decision = {
            "action": action,
            "reason": reason,
            "observed_moisture": m,
            "predicted_moisture": predicted_moisture,
            "target_range": [round(target_min, 2), round(target_max, 2)],
            "estimated_loss_rate": loss_rate,
            "prediction_horizon": self.prediction_horizon,
            "confidence": round(confidence, 2),
            "agent_type": self.agent_type,
            "preventive": preventive,
        }
        return decision, state
