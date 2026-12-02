from database.db import db
from models.agent_memory import AgentMemory


def load_internal_state(
    plant_id: int,
    agent_type: str = "model_based",
) -> dict | None:
    """Load the latest persisted internal model state for a plant."""
    record = (
        AgentMemory.query.filter_by(
            plant_id=plant_id,
            memory_type=f"{agent_type}_state",
        )
        .order_by(AgentMemory.created_at.desc(), AgentMemory.id.desc())
        .first()
    )
    return dict(record.memory_data) if record and isinstance(record.memory_data, dict) else None


def save_internal_state(
    plant_id: int,
    state_data: dict,
    agent_type: str = "model_based",
    commit: bool = True,
) -> AgentMemory:
    record = AgentMemory(
        plant_id=plant_id,
        memory_type=f"{agent_type}_state",
        memory_data=state_data,
    )
    db.session.add(record)
    if commit:
        db.session.commit()
    return record


def save_decision_record(
    plant_id: int,
    decision: dict,
    hour_step: int | None = None,
    simulation_id: str | None = None,
    commit: bool = True,
) -> AgentMemory:
    agent_type = decision["agent_type"]
    payload = {
        **decision,
        "hour_step": hour_step,
        "simulation_id": simulation_id,
    }
    record = AgentMemory(
        plant_id=plant_id,
        memory_type=f"{agent_type}_decision",
        memory_data=payload,
    )
    db.session.add(record)
    if commit:
        db.session.commit()
    return record


def save_evaluation_record(
    plant_id: int,
    evaluation_id: str,
    evaluation_data: dict,
    commit: bool = True,
) -> AgentMemory:
    record = AgentMemory(
        plant_id=plant_id,
        memory_type="agent_evaluation",
        memory_data={
            "evaluation_id": evaluation_id,
            **evaluation_data,
        },
    )
    db.session.add(record)
    if commit:
        db.session.commit()
    return record


def get_plant_decisions(
    plant_id: int,
    agent_type: str | None = None,
    limit: int = 100,
) -> list[dict]:
    query = AgentMemory.query.filter_by(plant_id=plant_id)
    if agent_type:
        query = query.filter_by(memory_type=f"{agent_type}_decision")
    else:
        query = query.filter(
            AgentMemory.memory_type.in_(["simple_reflex_decision", "model_based_decision"])
        )
    rows = (
        query.order_by(AgentMemory.created_at.desc(), AgentMemory.id.desc())
        .limit(limit)
        .all()
    )
    return [r.to_dict() for r in rows]


def get_plant_memories(
    plant_id: int,
    memory_type: str | None = None,
    limit: int = 100,
) -> list[dict]:
    query = AgentMemory.query.filter_by(plant_id=plant_id)
    if memory_type:
        query = query.filter_by(memory_type=memory_type)
    rows = (
        query.order_by(AgentMemory.created_at.desc(), AgentMemory.id.desc())
        .limit(limit)
        .all()
    )
    return [r.to_dict() for r in rows]


def get_evaluation_record_by_id(evaluation_id: str) -> AgentMemory | None:
    rows = (
        AgentMemory.query.filter_by(memory_type="agent_evaluation")
        .order_by(AgentMemory.created_at.desc(), AgentMemory.id.desc())
        .all()
    )
    for row in rows:
        data = row.memory_data or {}
        if data.get("evaluation_id") == evaluation_id:
            return row
    return None


def get_evaluation_by_id(evaluation_id: str) -> dict | None:
    row = get_evaluation_record_by_id(evaluation_id)
    return dict(row.memory_data) if row and isinstance(row.memory_data, dict) else None
