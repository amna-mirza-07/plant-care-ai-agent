from datetime import datetime, timezone
from database.db import db


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


class AgentMemory(db.Model):
    __tablename__ = "agent_memory"

    id = db.Column(db.Integer, primary_key=True)
    plant_id = db.Column(
        db.Integer,
        db.ForeignKey("plants.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    memory_type = db.Column(db.String(64), nullable=False, index=True)
    memory_data = db.Column(db.JSON, nullable=False, default=dict)
    created_at = db.Column(
        db.DateTime(timezone=True),
        nullable=False,
        default=utcnow,
        index=True,
    )

    plant = db.relationship("Plant", back_populates="agent_memories")

    def to_dict(self) -> dict:
        return {
            "id": self.id,
            "plant_id": self.plant_id,
            "memory_type": self.memory_type,
            "memory_data": self.memory_data,
            "created_at": self.created_at.isoformat() if self.created_at else None,
        }
