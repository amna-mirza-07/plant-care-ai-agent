from datetime import datetime, timezone
import threading

from database.db import db
from models.agent_memory import AgentMemory
from models.care_action import CareAction
from models.plant import Plant
from models.sensor_reading import SensorReading
from services.garden_scope import (
    apply_plant_scope_filter,
    get_plant_for_read_scope,
    is_demo_read_only,
)
from services.validation import (
    ValidationError,
    parse_float_in_range,
    parse_int_in_range,
    parse_iso_datetime,
)
from simulator.environment import EnvironmentConfig
from simulator.simulation_engine import SimulationEngine


class SimulationConflictError(ValidationError):
    """Raised when an overlapping simulation session is requested."""

    def __init__(self, message: str):
        super().__init__(message, status_code=409)


class SimulationService:
    """Coordinates simulation lifecycle and SQLite persistence safely."""

    def __init__(self):
        self._lock = threading.Lock()
        self._engine: SimulationEngine | None = None
        self._owner_user_id: int | None = None

    def _resolve_scoped_plants(
        self, raw_plant_ids, user_id: int | None
    ) -> list[Plant]:
        demo_locked = is_demo_read_only(user_id)

        if user_id is None and demo_locked:
            if isinstance(raw_plant_ids, list) and raw_plant_ids:
                for pid in raw_plant_ids:
                    if isinstance(pid, int) and not isinstance(pid, bool):
                        candidate = db.session.get(Plant, pid)
                        if candidate is not None and candidate.is_demo:
                            raise ValidationError(
                                "Demo plants cannot be modified by the simulator.",
                                status_code=403,
                            )
            raise ValidationError(
                "Authentication required. Demo plants cannot be modified by the simulator.",
                status_code=401,
            )

        if raw_plant_ids is not None:
            if not isinstance(raw_plant_ids, list) or not raw_plant_ids:
                raise ValidationError("Field 'plant_ids' must be a non-empty list of IDs.")
            plant_ids = [
                parse_int_in_range(pid, "plant_ids[]", minimum=1)
                for pid in raw_plant_ids
            ]
            plants = Plant.query.filter(Plant.id.in_(plant_ids)).order_by(Plant.id.asc()).all()
            by_id = {p.id: p for p in plants}
            for pid in plant_ids:
                plant = by_id.get(pid)
                if plant is None:
                    raise ValidationError("Plant not found.", status_code=404)
                if user_id is not None:
                    if plant.is_demo:
                        raise ValidationError(
                            "Demo plants cannot be modified by the simulator.",
                            status_code=403,
                        )
                    if plant.user_id != user_id:
                        raise ValidationError("Plant not found.", status_code=404)
                else:
                    if plant.user_id is not None:
                        raise ValidationError("Plant not found.", status_code=404)
            return plants

        plants = (
            apply_plant_scope_filter(
                Plant.query,
                user_id=user_id,
                include_demo=(user_id is None),
            )
            .order_by(Plant.id.asc())
            .all()
        )
        if not plants:
            raise ValidationError(
                "No plants found in database to simulate.", status_code=400
            )
        return plants

    def _build_config_and_plants(
        self, payload: dict | None, user_id: int | None = None
    ):
        data = payload if isinstance(payload, dict) else {}

        duration_hours = parse_int_in_range(
            data.get("duration_hours", 24), "duration_hours", minimum=1, maximum=168
        )
        initial_moisture = parse_float_in_range(
            data.get("initial_moisture", 60.0), "initial_moisture", 0.0, 100.0
        )
        moisture_loss_min = parse_int_in_range(
            data.get("moisture_loss_min", 3), "moisture_loss_min", minimum=0, maximum=50
        )
        moisture_loss_max = parse_int_in_range(
            data.get("moisture_loss_max", 8), "moisture_loss_max", minimum=0, maximum=50
        )
        if moisture_loss_min > moisture_loss_max:
            raise ValidationError(
                "Field 'moisture_loss_min' cannot exceed 'moisture_loss_max'."
            )

        rain_probability = parse_float_in_range(
            data.get("rain_probability", 0.20), "rain_probability", 0.0, 1.0
        )
        rain_moisture_gain = parse_float_in_range(
            data.get("rain_moisture_gain", 20.0), "rain_moisture_gain", 0.0, 100.0
        )
        watering_moisture_gain = parse_float_in_range(
            data.get("watering_moisture_gain", 25.0),
            "watering_moisture_gain",
            0.0,
            100.0,
        )
        seed = parse_int_in_range(data.get("seed", 1), "seed", minimum=0, maximum=2_147_483_647)

        plants = self._resolve_scoped_plants(data.get("plant_ids"), user_id=user_id)

        initial_moistures = None
        if isinstance(data.get("initial_moistures"), dict):
            initial_moistures = {
                int(k): parse_float_in_range(v, f"initial_moistures.{k}", 0.0, 100.0)
                for k, v in data["initial_moistures"].items()
            }

        predefined_sequences = data.get("environmental_sequences")
        start_time = parse_iso_datetime(data.get("start_time"), "start_time")

        config = EnvironmentConfig(
            duration_hours=duration_hours,
            initial_moisture=initial_moisture,
            moisture_loss_min=moisture_loss_min,
            moisture_loss_max=moisture_loss_max,
            rain_probability=rain_probability,
            rain_moisture_gain=rain_moisture_gain,
            watering_moisture_gain=watering_moisture_gain,
            seed=seed,
        )
        plant_dicts = [p.to_dict() for p in plants]
        return config, plant_dicts, initial_moistures, predefined_sequences, start_time

    def _persist_step_results(self, step_output: dict, sim_id: str) -> None:
        for item in step_output["results"]:
            recorded_at = datetime.fromisoformat(item["recorded_at"])
            db.session.add(
                SensorReading(
                    plant_id=item["plant_id"],
                    moisture=item["moisture"],
                    temperature=item["temperature"],
                    light_level=item["light_level"],
                    source="simulated",
                    simulation_id=sim_id,
                    hour_step=item["hour"],
                    recorded_at=recorded_at,
                )
            )

            if item["manual_water"]:
                db.session.add(
                    CareAction(
                        plant_id=item["plant_id"],
                        action_type="water",
                        description=(
                            f"Simulated watering (+{item['watering_gain']}%) at hour "
                            f"{item['hour']} ({sim_id})."
                        ),
                        moisture_before=item["moisture_before"],
                        moisture_after=item["moisture_after"],
                        source="simulated",
                    )
                )

            plant = db.session.get(Plant, item["plant_id"])
            if plant is not None:
                plant.moisture = item["moisture"]
                plant.temperature = item["temperature"]
                plant.light_hours = item["light_level"]
                plant.status = item["status"]
                if item["manual_water"]:
                    plant.last_watered = recorded_at

        db.session.commit()

    def _record_session_metadata(self, engine: SimulationEngine, memory_type: str) -> None:
        exported = engine.export_environmental_sequences()
        for pid in engine.plant_states:
            db.session.add(
                AgentMemory(
                    plant_id=pid,
                    memory_type=memory_type,
                    memory_data={
                        "simulation_id": engine.simulation_id,
                        "seed": engine.config.seed,
                        "duration_hours": engine.config.duration_hours,
                        "current_step": engine.current_step,
                        "status": engine.status,
                        "sequence": exported["sequences"].get(str(pid), []),
                    },
                )
            )
        db.session.commit()

    def start_simulation(
        self, payload: dict | None = None, user_id: int | None = None
    ) -> dict:
        with self._lock:
            if self._engine is not None and self._engine.status == "running":
                raise SimulationConflictError(
                    f"Simulation '{self._engine.simulation_id}' is already running. "
                    "Complete or reset it before starting a new session."
                )

            config, plant_dicts, init_moistures, predef_seq, start_time = (
                self._build_config_and_plants(payload, user_id=user_id)
            )
            engine = SimulationEngine(
                plants=plant_dicts,
                config=config,
                initial_moistures=init_moistures,
                predefined_sequences=predef_seq,
                start_time=start_time,
            )
            self._engine = engine
            self._owner_user_id = user_id
            self._record_session_metadata(engine, memory_type="simulation_session")
            return engine.get_status(include_sequence=True)

    def step_simulation(
        self, payload: dict | None = None, user_id: int | None = None
    ) -> dict:
        if user_id is None and is_demo_read_only(None):
            raise ValidationError("Authentication required.", status_code=401)
        with self._lock:
            if self._engine is None:
                raise ValidationError(
                    "No simulation session initialized. Call POST /api/simulation/start first.",
                    status_code=400,
                )
            if self._owner_user_id != user_id:
                raise ValidationError(
                    "No simulation session initialized for your garden.",
                    status_code=404,
                )
            if self._engine.status != "running":
                raise SimulationConflictError(
                    f"Simulation '{self._engine.simulation_id}' is already '{self._engine.status}'. "
                    "Reset before starting a new simulation."
                )

            data = payload if isinstance(payload, dict) else {}
            water_ids = data.get("water_plant_ids")
            if water_ids is not None:
                if not isinstance(water_ids, list):
                    raise ValidationError("Field 'water_plant_ids' must be a list of IDs.")
                water_ids = [
                    parse_int_in_range(pid, "water_plant_ids[]", minimum=1)
                    for pid in water_ids
                ]

            step_output = self._engine.step(water_plant_ids=water_ids)
            self._persist_step_results(step_output, self._engine.simulation_id)

            if self._engine.status == "completed":
                self._record_session_metadata(
                    self._engine, memory_type="simulation_summary"
                )

            return {
                **step_output,
                "simulation": self._engine.get_status(include_sequence=False),
            }

    def run_simulation(
        self, payload: dict | None = None, user_id: int | None = None
    ) -> dict:
        with self._lock:
            if self._engine is not None and self._engine.status == "running":
                raise SimulationConflictError(
                    f"Simulation '{self._engine.simulation_id}' is already running. "
                    "Reset or step the active session before starting a full run."
                )

            data = payload if isinstance(payload, dict) else {}
            config, plant_dicts, init_moistures, predef_seq, start_time = (
                self._build_config_and_plants(data, user_id=user_id)
            )
            raw_schedule = data.get("water_schedule")
            water_schedule = None
            if isinstance(raw_schedule, dict):
                water_schedule = {
                    int(hour): [int(pid) for pid in pids]
                    for hour, pids in raw_schedule.items()
                }

            engine = SimulationEngine(
                plants=plant_dicts,
                config=config,
                initial_moistures=init_moistures,
                predefined_sequences=predef_seq,
                start_time=start_time,
            )
            self._engine = engine
            self._owner_user_id = user_id
            step_outputs = engine.run_all(water_schedule=water_schedule)
            for step_output in step_outputs:
                self._persist_step_results(step_output, engine.simulation_id)

            self._record_session_metadata(engine, memory_type="simulation_summary")

            return {
                "simulation_id": engine.simulation_id,
                "status": engine.status,
                "steps_executed": len(step_outputs),
                "simulation": engine.get_status(include_sequence=True),
            }

    def get_status(
        self, include_sequence: bool = False, user_id: int | None = None
    ) -> dict:
        with self._lock:
            if self._engine is None or self._owner_user_id != user_id:
                return {
                    "simulation_id": None,
                    "status": "idle",
                    "current_step": 0,
                    "total_steps": 0,
                    "plants": [],
                }
            return self._engine.get_status(include_sequence=include_sequence)

    def get_history(
        self,
        plant_id: int,
        simulation_id: str | None = None,
        limit: int = 100,
        user_id: int | None = None,
    ) -> list[SensorReading]:
        get_plant_for_read_scope(
            plant_id, user_id=user_id, allow_demo=(user_id is None)
        )
        query = SensorReading.query.filter_by(plant_id=plant_id, source="simulated")
        if simulation_id:
            query = query.filter_by(simulation_id=simulation_id)
        return (
            query.order_by(SensorReading.recorded_at.asc(), SensorReading.id.asc())
            .limit(limit)
            .all()
        )

    def reset_simulation(self, user_id: int | None = None) -> dict:
        if user_id is None and is_demo_read_only(None):
            raise ValidationError("Authentication required.", status_code=401)
        with self._lock:
            if self._engine is not None and self._owner_user_id != user_id:
                raise ValidationError(
                    "No active simulation for your garden.", status_code=404
                )
            previous_id = self._engine.simulation_id if self._engine else None
            self._engine = None
            self._owner_user_id = None

        preserved_count = (
            apply_plant_scope_filter(
                SensorReading.query.join(Plant).filter(
                    SensorReading.source == "simulated"
                ),
                user_id=user_id,
                include_demo=(user_id is None),
            ).count()
        )
        return {
            "status": "idle",
            "previous_simulation_id": previous_id,
            "preserved_simulated_readings": preserved_count,
        }


simulation_service = SimulationService()
