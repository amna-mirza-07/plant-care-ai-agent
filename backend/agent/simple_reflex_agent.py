from typing import Any


class SimpleReflexAgent:
    """Stateless condition-action agent using only current sensor conditions."""

    agent_type = "simple_reflex"

    @staticmethod
    def _is_valid_number(value: Any) -> bool:
        return isinstance(value, (int, float)) and not isinstance(value, bool)

    def decide(self, observation: dict[str, Any]) -> dict[str, Any]:
        """Select a care action purely from the current sensor observation."""
        moisture = observation.get("moisture")
        target_min = observation.get("target_moisture_min", 40.0)
        target_max = observation.get("target_moisture_max", 70.0)
        temperature = observation.get("temperature", 22.0)
        light_level = observation.get("light_level", observation.get("light_hours", 5.0))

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

        if not self._is_valid_number(moisture) or float(moisture) < 0 or float(moisture) > 100:
            return {
                "action": "inspect",
                "reason": "Missing or invalid soil moisture reading; sensor inspection required.",
                "observed_moisture": None,
                "target_range": [round(target_min, 2), round(target_max, 2)],
                "confidence": 0.0,
                "agent_type": self.agent_type,
            }

        m = round(float(moisture), 2)
        temp_val = round(float(temperature), 2) if self._is_valid_number(temperature) else 22.0
        light_val = round(float(light_level), 2) if self._is_valid_number(light_level) else 5.0

        if m < target_min:
            deficit = target_min - m
            confidence = round(min(0.99, 0.82 + deficit / 100.0), 2)
            env_note = (
                f" Elevated temp ({temp_val}°C) and light ({light_val}) increase drying stress."
                if temp_val >= 24.0 or light_val >= 6.0
                else ""
            )
            return {
                "action": "water",
                "reason": (
                    f"Current soil moisture ({m}%) is below target minimum ({target_min}%)."
                    f"{env_note}"
                ),
                "observed_moisture": m,
                "target_range": [round(target_min, 2), round(target_max, 2)],
                "confidence": confidence,
                "agent_type": self.agent_type,
            }

        if m <= target_max:
            return {
                "action": "maintain",
                "reason": (
                    f"Current soil moisture ({m}%) is within target range "
                    f"({target_min}%–{target_max}%). Maintain current conditions."
                ),
                "observed_moisture": m,
                "target_range": [round(target_min, 2), round(target_max, 2)],
                "confidence": 0.92,
                "agent_type": self.agent_type,
            }

        return {
            "action": "hold",
            "reason": (
                f"Current soil moisture ({m}%) exceeds target maximum ({target_max}%). "
                "Do not water to prevent overwatering."
            ),
            "observed_moisture": m,
            "target_range": [round(target_min, 2), round(target_max, 2)],
            "confidence": 0.95,
            "agent_type": self.agent_type,
        }
