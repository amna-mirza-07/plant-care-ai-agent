from dataclasses import asdict, dataclass
from datetime import datetime, timedelta, timezone
import math
import random


@dataclass
class EnvironmentConfig:
    """Configuration for deterministic 24-hour plant environment simulation.

    Moisture update order per hourly step:
      1. Natural evaporation loss: subtract random integer in [moisture_loss_min, moisture_loss_max] (default 3..8%).
      2. Rainfall event: with probability rain_probability (default 20%), add rain_moisture_gain (default +20%).
      3. Manual watering: if triggered for the plant in this step, add watering_moisture_gain (default +25%).
      4. Clamp: clamp resulting moisture strictly to [min_moisture, max_moisture] (default 0..100%).
    """

    duration_hours: int = 24
    initial_moisture: float = 60.0
    moisture_loss_min: int = 3
    moisture_loss_max: int = 8
    rain_probability: float = 0.20
    rain_moisture_gain: float = 20.0
    watering_moisture_gain: float = 25.0
    min_moisture: float = 0.0
    max_moisture: float = 100.0
    seed: int = 1
    base_temperature: float = 22.0
    temp_amplitude: float = 3.0
    peak_light_level: float = 8.0

    def to_dict(self) -> dict:
        return asdict(self)


DEFAULT_START_TIME = datetime(2026, 1, 1, 6, 0, 0, tzinfo=timezone.utc)


class PlantEnvironment:
    """Deterministic, isolated random environment generator for plant telemetry."""

    def __init__(self, config: EnvironmentConfig, seed_override: int | None = None):
        self.config = config
        self.seed = config.seed if seed_override is None else seed_override
        self._rng = random.Random(self.seed)

    def clamp_moisture(self, value: float) -> float:
        bounded = max(self.config.min_moisture, min(self.config.max_moisture, value))
        return round(bounded, 2)

    def apply_moisture_step(
        self,
        current_moisture: float,
        natural_loss: int,
        rain_gain: float = 0.0,
        manual_water: bool = False,
    ) -> tuple[float, dict]:
        """Apply moisture changes in documented order and clamp to [0, 100].

        Order:
          1. Subtract natural evaporation loss
          2. Add rainfall moisture gain (if rain occurred)
          3. Add manual watering moisture gain (+25% if triggered)
          4. Clamp to [min_moisture, max_moisture]
        """
        after_loss = current_moisture - natural_loss
        after_rain = after_loss + rain_gain
        watering_gain = self.config.watering_moisture_gain if manual_water else 0.0
        unclamped = after_rain + watering_gain
        clamped = self.clamp_moisture(unclamped)

        return clamped, {
            "moisture_before": round(current_moisture, 2),
            "natural_loss": natural_loss,
            "rain_gain": round(rain_gain, 2),
            "watering_gain": round(watering_gain, 2),
            "moisture_after": clamped,
        }

    def generate_sequence(
        self,
        duration_hours: int | None = None,
        start_time: datetime | None = None,
        temp_offset: float = 0.0,
        light_factor: float = 1.0,
    ) -> list[dict]:
        """Generate an exportable hourly environmental sequence independent of agent actions."""
        hours = duration_hours or self.config.duration_hours
        base_time = start_time or DEFAULT_START_TIME
        sequence: list[dict] = []

        for step_idx in range(1, hours + 1):
            hour_of_day = (base_time + timedelta(hours=step_idx)).hour
            natural_loss = self._rng.randint(
                self.config.moisture_loss_min,
                self.config.moisture_loss_max,
            )
            rain_occurred = self._rng.random() < self.config.rain_probability
            rain_gain = self.config.rain_moisture_gain if rain_occurred else 0.0

            # Diurnal temperature wave peaking around 14:00
            diurnal_phase = ((hour_of_day - 8) / 24.0) * 2 * math.pi
            temp_noise = self._rng.uniform(-0.4, 0.4)
            rain_cooling = -1.2 if rain_occurred else 0.0
            temperature = round(
                self.config.base_temperature
                + temp_offset
                + self.config.temp_amplitude * math.sin(diurnal_phase)
                + rain_cooling
                + temp_noise,
                2,
            )

            # Diurnal light curve active between 06:00 and 19:00
            if 6 <= hour_of_day <= 19:
                day_progress = (hour_of_day - 6) / 13.0
                solar = math.sin(day_progress * math.pi)
                cloud_factor = 0.65 if rain_occurred else 1.0
                light_jitter = self._rng.uniform(0.92, 1.08)
                light_level = round(
                    max(
                        0.0,
                        self.config.peak_light_level
                        * solar
                        * light_factor
                        * cloud_factor
                        * light_jitter,
                    ),
                    2,
                )
            else:
                light_level = 0.0

            events = ["natural_evaporation"]
            if rain_occurred:
                events.append("rainfall")
            if light_level >= 5.5:
                events.append("high_light")

            recorded_at = (base_time + timedelta(hours=step_idx)).isoformat()
            sequence.append(
                {
                    "hour": step_idx,
                    "recorded_at": recorded_at,
                    "natural_loss": natural_loss,
                    "rain_occurred": rain_occurred,
                    "rain_gain": round(rain_gain, 2),
                    "temperature": temperature,
                    "light_level": light_level,
                    "events": events,
                }
            )

        return sequence
