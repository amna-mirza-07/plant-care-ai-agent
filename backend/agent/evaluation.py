from datetime import datetime
from typing import Any
import uuid

from agent.agent_memory import (
    save_decision_record,
    save_evaluation_record,
    save_internal_state,
)
from agent.decision_engine import DecisionEngine
from agent.model_based_agent import ModelBasedReflexAgent
from database.db import db
from models.care_action import CareAction
from models.plant import Plant
from models.sensor_reading import SensorReading
from services.garden_scope import apply_plant_scope_filter, is_demo_read_only
from services.validation import (
    ValidationError,
    parse_float_in_range,
    parse_int_in_range,
)
from simulator.environment import EnvironmentConfig
from simulator.simulation_engine import SimulationEngine

SCORING_FORMULA = (
    "score = clamp(100 - 4.0 * hours_below_target - 6.0 * critical_low_moisture_events "
    "- 5.0 * unnecessary_watering_actions - 0.5 * hours_above_target "
    "+ min(6.0, 1.5 * preventive_watering_actions), 0, 100)"
)

SCORING_LIMITATIONS = (
    "Weights heuristic penalties for dry stress, critical dry events, overwatering, "
    "and unnecessary watering against a bounded bonus for preventive actions; "
    "assumes uniform per-hour drying cost across species and does not model root-rot lag."
)


def _score_metrics(metrics: dict[str, Any]) -> float:
    raw = (
        100.0
        - 4.0 * metrics["hours_below_target"]
        - 6.0 * metrics["critical_low_moisture_events"]
        - 5.0 * metrics["unnecessary_watering_actions"]
        - 0.5 * metrics["hours_above_target"]
        + min(6.0, 1.5 * metrics["preventive_watering_actions"])
    )
    return round(max(0.0, min(100.0, raw)), 2)


def _run_agent_on_sequence(
    agent_type: str,
    plants: list[dict[str, Any]],
    config: EnvironmentConfig,
    exported_sequences: dict[str, list[dict[str, Any]]],
    initial_moistures: dict[int, float] | None,
    evaluation_id: str,
    decision_engine: DecisionEngine,
    persist: bool = True,
) -> dict[str, Any]:
    """Run one agent inside its own isolated SimulationEngine using identical environmental inputs."""
    sim_id = f"{evaluation_id}-{agent_type}"
    engine = SimulationEngine(
        plants=plants,
        config=config,
        initial_moistures=initial_moistures,
        predefined_sequences=exported_sequences,
        simulation_id=sim_id,
    )

    internal_states: dict[int, dict[str, Any]] = {}
    if agent_type == "model_based":
        for p in plants:
            internal_states[int(p["id"])] = ModelBasedReflexAgent.create_empty_state(
                int(p["id"])
            )

    last_rain_by_plant: dict[int, tuple[bool, float]] = {
        int(p["id"]): (False, 0.0) for p in plants
    }
    last_watered_by_plant: dict[int, bool] = {int(p["id"]): False for p in plants}

    watering_actions = 0
    preventive_watering_actions = 0
    unnecessary_watering_actions = 0
    hours_below_target = 0
    hours_above_target = 0
    critical_low_events = 0
    moisture_samples: list[float] = []
    timeline: list[dict[str, Any]] = []

    for hour in range(1, config.duration_hours + 1):
        # Step 1: Each plant observes current state and agent decides before next watering
        water_plant_ids: list[int] = []
        hour_decisions: dict[int, dict[str, Any]] = {}

        for pid, state in engine.plant_states.items():
            env_step = engine.environmental_sequences[str(pid)][hour - 1]
            rain_occurred, rain_gain = last_rain_by_plant[pid]
            was_watered = last_watered_by_plant[pid]

            obs = {
                "plant_id": pid,
                "moisture": state.moisture,
                "target_moisture_min": state.target_moisture_min,
                "target_moisture_max": state.target_moisture_max,
                "temperature": env_step["temperature"],
                "light_level": env_step["light_level"],
                "rain_occurred": rain_occurred,
                "rain_gain": rain_gain,
                "watered_since_last": was_watered,
                "watering_gain": config.watering_moisture_gain if was_watered else 0.0,
                "recorded_at": env_step["recorded_at"],
            }

            decision, next_state = decision_engine.evaluate_observation(
                agent_type=agent_type,
                observation=obs,
                internal_state=internal_states.get(pid),
                simulation_id=sim_id,
                hour_step=hour,
            )
            if agent_type == "model_based" and next_state is not None:
                internal_states[pid] = next_state

            hour_decisions[pid] = decision
            if decision["action"] == "water":
                water_plant_ids.append(pid)
                watering_actions += 1
                if (
                    state.target_moisture_min
                    <= state.moisture
                    <= state.target_moisture_max
                ):
                    if decision.get("preventive"):
                        preventive_watering_actions += 1
                    elif state.moisture >= (
                        state.target_moisture_min + state.target_moisture_max
                    ) / 2.0:
                        unnecessary_watering_actions += 1
                elif state.moisture > state.target_moisture_max:
                    unnecessary_watering_actions += 1

        # Step 2: Advance the isolated simulation one hourly step with approved watering
        step_output = engine.step(water_plant_ids=water_plant_ids)

        for item in step_output["results"]:
            pid = item["plant_id"]
            m_after = item["moisture"]
            state = engine.plant_states[pid]
            moisture_samples.append(m_after)

            if m_after < state.target_moisture_min:
                hours_below_target += 1
            if m_after > state.target_moisture_max:
                hours_above_target += 1
            critical_floor = max(0.0, state.target_moisture_min - 8.0)
            if m_after < critical_floor:
                critical_low_events += 1

            last_rain_by_plant[pid] = (
                bool(item["rain_occurred"]),
                float(item["rain_gain"]),
            )
            last_watered_by_plant[pid] = bool(item["manual_water"])

            decision = hour_decisions[pid]
            if persist:
                db.session.add(
                    SensorReading(
                        plant_id=pid,
                        moisture=m_after,
                        temperature=item["temperature"],
                        light_level=item["light_level"],
                        source="simulated",
                        simulation_id=sim_id,
                        hour_step=hour,
                        recorded_at=datetime.fromisoformat(item["recorded_at"]),
                    )
                )
                save_decision_record(
                    plant_id=pid,
                    decision=decision,
                    hour_step=hour,
                    simulation_id=sim_id,
                    commit=False,
                )
                if item["manual_water"]:
                    db.session.add(
                        CareAction(
                            plant_id=pid,
                            action_type="water",
                            description=f"[{agent_type} @ hr {hour}] {decision['reason']}",
                            moisture_before=item["moisture_before"],
                            moisture_after=item["moisture_after"],
                            source=f"agent_{agent_type}",
                        )
                    )

            timeline.append(
                {
                    "hour": hour,
                    "plant_id": pid,
                    "plant_name": item["plant_name"],
                    "observed_moisture_before_step": decision["observed_moisture"],
                    "action": decision["action"],
                    "reason": decision["reason"],
                    "predicted_moisture": decision.get("predicted_moisture"),
                    "moisture_after_step": m_after,
                    "rain_occurred": item["rain_occurred"],
                    "manual_water": item["manual_water"],
                }
            )

    if persist:
        if agent_type == "model_based":
            for pid, m_state in internal_states.items():
                save_internal_state(
                    plant_id=pid,
                    state_data=m_state,
                    agent_type="model_based",
                    commit=False,
                )
        db.session.commit()

    avg_moisture = (
        round(sum(moisture_samples) / len(moisture_samples), 2)
        if moisture_samples
        else 0.0
    )
    final_by_plant = {
        str(pid): s.moisture for pid, s in engine.plant_states.items()
    }
    avg_final_moisture = (
        round(sum(final_by_plant.values()) / len(final_by_plant), 2)
        if final_by_plant
        else 0.0
    )

    metrics = {
        "agent_type": agent_type,
        "simulation_id": sim_id,
        "watering_actions": watering_actions,
        "average_soil_moisture": avg_moisture,
        "time_spent_below_target_hours": hours_below_target,
        "hours_below_target": hours_below_target,
        "hours_above_target": hours_above_target,
        "critical_low_moisture_events": critical_low_events,
        "preventive_watering_actions": preventive_watering_actions,
        "unnecessary_watering_actions": unnecessary_watering_actions,
        "final_moisture": avg_final_moisture,
        "final_moisture_by_plant": final_by_plant,
    }
    metrics["overall_score"] = _score_metrics(metrics)

    return {
        "metrics": metrics,
        "timeline": timeline,
    }


def compare_agents(
    payload: dict[str, Any] | None = None,
    user_id: int | None = None,
) -> dict[str, Any]:
    """Run Simple Reflex vs. Model-Based Reflex on identical environmental sequences."""
    data = payload if isinstance(payload, dict) else {}

    duration_hours = parse_int_in_range(
        data.get("duration_hours", 24), "duration_hours", minimum=1, maximum=168
    )
    initial_moisture = parse_float_in_range(
        data.get("initial_moisture", 60.0), "initial_moisture", 0.0, 100.0
    )
    seed = parse_int_in_range(
        data.get("seed", 1), "seed", minimum=0, maximum=2_147_483_647
    )
    prediction_horizon = parse_int_in_range(
        data.get("prediction_horizon", 3), "prediction_horizon", minimum=1, maximum=24
    )
    rain_probability = parse_float_in_range(
        data.get("rain_probability", 0.20), "rain_probability", 0.0, 1.0
    )

    demo_locked = is_demo_read_only(user_id)
    raw_plant_ids = data.get("plant_ids")
    if user_id is None and demo_locked:
        if isinstance(raw_plant_ids, list):
            for pid in raw_plant_ids:
                if isinstance(pid, int) and not isinstance(pid, bool):
                    candidate = db.session.get(Plant, pid)
                    if candidate is not None and candidate.is_demo:
                        raise ValidationError(
                            "Demo plants are read-only and cannot be modified.",
                            status_code=403,
                        )
        raise ValidationError(
            "Authentication required. Demo plants cannot be modified.",
            status_code=401,
        )

    if raw_plant_ids is not None:
        if not isinstance(raw_plant_ids, list) or not raw_plant_ids:
            raise ValidationError("Field 'plant_ids' must be a non-empty list of IDs.")
        pids = [parse_int_in_range(pid, "plant_ids[]", minimum=1) for pid in raw_plant_ids]
        plants = Plant.query.filter(Plant.id.in_(pids)).order_by(Plant.id.asc()).all()
        by_id = {p.id: p for p in plants}
        for pid in pids:
            plant = by_id.get(pid)
            if plant is None:
                raise ValidationError(
                    "One or more requested plant IDs were not found.", status_code=404
                )
            if user_id is not None:
                if plant.is_demo:
                    raise ValidationError(
                        "Demo plants are read-only and cannot be modified.",
                        status_code=403,
                    )
                if plant.user_id != user_id:
                    raise ValidationError(
                        "One or more requested plant IDs were not found.",
                        status_code=404,
                    )
            elif plant.user_id is not None:
                raise ValidationError(
                    "One or more requested plant IDs were not found.", status_code=404
                )
    else:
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
            raise ValidationError("No plants available for agent comparison.", status_code=400)

    initial_moistures = None
    if isinstance(data.get("initial_moistures"), dict):
        initial_moistures = {
            int(k): parse_float_in_range(v, f"initial_moistures.{k}", 0.0, 100.0)
            for k, v in data["initial_moistures"].items()
        }

    plant_dicts = [p.to_dict() for p in plants]
    config = EnvironmentConfig(
        duration_hours=duration_hours,
        initial_moisture=initial_moisture,
        rain_probability=rain_probability,
        seed=seed,
    )

    # Generate master environmental sequence once (Sprint 3 deterministic replay)
    master_engine = SimulationEngine(
        plants=plant_dicts,
        config=config,
        initial_moistures=initial_moistures,
        predefined_sequences=data.get("environmental_sequences"),
    )
    exported = master_engine.export_environmental_sequences()

    evaluation_id = f"eval-{uuid.uuid4().hex[:12]}"
    decision_engine = DecisionEngine(
        prediction_horizon=prediction_horizon,
        watering_gain=config.watering_moisture_gain,
    )

    simple_result = _run_agent_on_sequence(
        agent_type="simple_reflex",
        plants=plant_dicts,
        config=config,
        exported_sequences=exported["sequences"],
        initial_moistures=initial_moistures,
        evaluation_id=evaluation_id,
        decision_engine=decision_engine,
        persist=True,
    )
    model_result = _run_agent_on_sequence(
        agent_type="model_based",
        plants=plant_dicts,
        config=config,
        exported_sequences=exported["sequences"],
        initial_moistures=initial_moistures,
        evaluation_id=evaluation_id,
        decision_engine=decision_engine,
        persist=True,
    )

    s_score = simple_result["metrics"]["overall_score"]
    m_score = model_result["metrics"]["overall_score"]
    if m_score > s_score:
        winner = "model_based"
    elif s_score > m_score:
        winner = "simple_reflex"
    else:
        winner = "tie"

    evaluation_payload = {
        "evaluation_id": evaluation_id,
        "seed": seed,
        "duration_hours": duration_hours,
        "prediction_horizon": prediction_horizon,
        "initial_moisture": initial_moisture,
        "plant_ids": [p["id"] for p in plant_dicts],
        "winner": winner,
        "scoring_formula": SCORING_FORMULA,
        "scoring_limitations": SCORING_LIMITATIONS,
        "simple_reflex": simple_result["metrics"],
        "model_based": model_result["metrics"],
        "environmental_sequences": exported["sequences"],
        "timelines": {
            "simple_reflex": simple_result["timeline"],
            "model_based": model_result["timeline"],
        },
    }

    save_evaluation_record(
        plant_id=plant_dicts[0]["id"],
        evaluation_id=evaluation_id,
        evaluation_data=evaluation_payload,
        commit=True,
    )

    return evaluation_payload
