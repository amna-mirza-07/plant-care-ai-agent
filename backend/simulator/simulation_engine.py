from dataclasses import asdict, dataclass, field
from datetime import datetime, timezone
import uuid

from services.validation import derive_plant_status
from simulator.environment import EnvironmentConfig, PlantEnvironment


@dataclass
class PlantSimState:
    plant_id: int
    plant_name: str
    moisture: float
    target_moisture_min: float
    target_moisture_max: float
    temperature: float
    light_level: float
    watering_count: int = 0
    rain_events_received: int = 0
    status: str = "Healthy"
    history: list[dict] = field(default_factory=list)

    def to_dict(self) -> dict:
        data = asdict(self)
        data["history_count"] = len(self.history)
        return data


class SimulationEngine:
    """Multi-plant hourly simulation engine with reproducible, exportable environmental sequences."""

    def __init__(
        self,
        plants: list[dict],
        config: EnvironmentConfig | None = None,
        initial_moistures: dict[int, float] | None = None,
        predefined_sequences: dict[str, list[dict]] | list[dict] | None = None,
        start_time: datetime | None = None,
        simulation_id: str | None = None,
    ):
        if not plants:
            raise ValueError("SimulationEngine requires at least one plant.")

        self.simulation_id = simulation_id or f"sim-{uuid.uuid4().hex[:12]}"
        self.config = config or EnvironmentConfig()
        self.start_time = start_time or datetime(2026, 1, 1, 6, 0, 0, tzinfo=timezone.utc)
        self.current_step = 0
        self.status = "running"

        self._env_helper = PlantEnvironment(self.config)
        self.plant_states: dict[int, PlantSimState] = {}
        self.environmental_sequences: dict[str, list[dict]] = {}

        ordered_plants = sorted(plants, key=lambda p: p["id"])
        for idx, plant in enumerate(ordered_plants):
            pid = int(plant["id"])
            init_m = (
                float(initial_moistures[pid])
                if initial_moistures and pid in initial_moistures
                else float(self.config.initial_moisture)
            )
            init_m = self._env_helper.clamp_moisture(init_m)
            t_min = float(plant.get("target_moisture_min", 40.0))
            t_max = float(plant.get("target_moisture_max", 70.0))

            self.plant_states[pid] = PlantSimState(
                plant_id=pid,
                plant_name=plant["name"],
                moisture=init_m,
                target_moisture_min=t_min,
                target_moisture_max=t_max,
                temperature=float(plant.get("temperature", self.config.base_temperature)),
                light_level=float(plant.get("light_hours", 5.0)),
                status=derive_plant_status(init_m, t_min, t_max),
            )

            seq = self._resolve_plant_sequence(
                plant_id=pid,
                plant_index=idx,
                plant=plant,
                predefined_sequences=predefined_sequences,
            )
            self.environmental_sequences[str(pid)] = seq

    def _resolve_plant_sequence(
        self,
        plant_id: int,
        plant_index: int,
        plant: dict,
        predefined_sequences: dict[str, list[dict]] | list[dict] | None,
    ) -> list[dict]:
        if isinstance(predefined_sequences, list):
            if len(predefined_sequences) < self.config.duration_hours:
                raise ValueError(
                    "Provided environmental sequence is shorter than duration_hours."
                )
            return [dict(item) for item in predefined_sequences[: self.config.duration_hours]]

        if isinstance(predefined_sequences, dict):
            key = str(plant_id) if str(plant_id) in predefined_sequences else plant_id
            if key in predefined_sequences:
                seq = predefined_sequences[key]
                if len(seq) < self.config.duration_hours:
                    raise ValueError(
                        f"Environmental sequence for plant {plant_id} is shorter than duration_hours."
                    )
                return [dict(item) for item in seq[: self.config.duration_hours]]

        # Derive deterministic per-plant seed so index 0 uses config.seed directly
        # and each plant maintains independent environmental variations.
        plant_seed = self.config.seed + (plant_index * 1009)
        temp_offset = round(((plant_index % 3) - 1) * 0.8, 2)
        light_factor = round(0.85 + (plant_index % 4) * 0.1, 2)
        plant_env = PlantEnvironment(self.config, seed_override=plant_seed)
        return plant_env.generate_sequence(
            duration_hours=self.config.duration_hours,
            start_time=self.start_time,
            temp_offset=temp_offset,
            light_factor=light_factor,
        )

    def step(self, water_plant_ids: set[int] | list[int] | None = None) -> dict:
        """Advance the simulation by exactly one hourly step."""
        if self.current_step >= self.config.duration_hours:
            self.status = "completed"
            raise RuntimeError("Simulation has already completed all hourly steps.")

        water_set = {int(pid) for pid in (water_plant_ids or [])}
        step_index = self.current_step
        hour_number = step_index + 1
        step_results: list[dict] = []

        for pid, state in self.plant_states.items():
            env_step = self.environmental_sequences[str(pid)][step_index]
            manual_water = pid in water_set

            new_moisture, breakdown = self._env_helper.apply_moisture_step(
                current_moisture=state.moisture,
                natural_loss=int(env_step["natural_loss"]),
                rain_gain=float(env_step["rain_gain"]),
                manual_water=manual_water,
            )

            events = list(env_step.get("events", []))
            if manual_water:
                events.append("manual_watering")
                state.watering_count += 1
            if env_step.get("rain_occurred"):
                state.rain_events_received += 1

            state.moisture = new_moisture
            state.temperature = float(env_step["temperature"])
            state.light_level = float(env_step["light_level"])
            state.status = derive_plant_status(
                new_moisture, state.target_moisture_min, state.target_moisture_max
            )

            snapshot = {
                "plant_id": pid,
                "plant_name": state.plant_name,
                "hour": hour_number,
                "recorded_at": env_step["recorded_at"],
                "moisture": new_moisture,
                "temperature": state.temperature,
                "light_level": state.light_level,
                "rain_occurred": bool(env_step["rain_occurred"]),
                "manual_water": manual_water,
                "events": events,
                "status": state.status,
                **breakdown,
            }
            state.history.append(snapshot)
            step_results.append(snapshot)

        self.current_step = hour_number
        if self.current_step >= self.config.duration_hours:
            self.status = "completed"

        return {
            "simulation_id": self.simulation_id,
            "hour": hour_number,
            "status": self.status,
            "results": step_results,
        }

    def run_all(self, water_schedule: dict[int, list[int]] | None = None) -> list[dict]:
        """Run all remaining hourly steps up to duration_hours."""
        outputs: list[dict] = []
        schedule = water_schedule or {}
        while self.current_step < self.config.duration_hours:
            next_hour = self.current_step + 1
            outputs.append(self.step(water_plant_ids=schedule.get(next_hour)))
        return outputs

    def export_environmental_sequences(self) -> dict:
        """Export exact environmental inputs so Sprint 4 agents can replay identically."""
        return {
            "simulation_id": self.simulation_id,
            "seed": self.config.seed,
            "duration_hours": self.config.duration_hours,
            "config": self.config.to_dict(),
            "sequences": {
                pid: [dict(step) for step in seq]
                for pid, seq in self.environmental_sequences.items()
            },
        }

    def get_status(self, include_sequence: bool = False) -> dict:
        payload = {
            "simulation_id": self.simulation_id,
            "status": self.status,
            "seed": self.config.seed,
            "current_step": self.current_step,
            "total_steps": self.config.duration_hours,
            "config": self.config.to_dict(),
            "plants": [
                {
                    "plant_id": s.plant_id,
                    "plant_name": s.plant_name,
                    "moisture": s.moisture,
                    "target_moisture_min": s.target_moisture_min,
                    "target_moisture_max": s.target_moisture_max,
                    "temperature": s.temperature,
                    "light_level": s.light_level,
                    "status": s.status,
                    "watering_count": s.watering_count,
                    "rain_events_received": s.rain_events_received,
                    "steps_recorded": len(s.history),
                }
                for s in self.plant_states.values()
            ],
        }
        if include_sequence:
            payload["environmental_sequences"] = self.export_environmental_sequences()
        return payload
