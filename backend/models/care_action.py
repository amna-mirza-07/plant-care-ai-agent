from datetime import datetime, timezone
from sqlalchemy import CheckConstraint
from sqlalchemy.orm import validates
from database.db import db


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


class CareAction(db.Model):
    __tablename__ = "care_actions"
    __table_args__ = (
        CheckConstraint(
            "moisture_before IS NULL OR (moisture_before >= 0 AND moisture_before <= 100)",
            name="ck_care_actions_moisture_before_range",
        ),
        CheckConstraint(
            "moisture_after IS NULL OR (moisture_after >= 0 AND moisture_after <= 100)",
            name="ck_care_actions_moisture_after_range",
        ),
    )

    id = db.Column(db.Integer, primary_key=True)
    plant_id = db.Column(
        db.Integer,
        db.ForeignKey("plants.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    action_type = db.Column(db.String(64), nullable=False, index=True)
    description = db.Column(db.String(500), nullable=False)
    moisture_before = db.Column(db.Float, nullable=True)
    moisture_after = db.Column(db.Float, nullable=True)
    source = db.Column(db.String(32), nullable=False, default="manual")
    created_at = db.Column(
        db.DateTime(timezone=True),
        nullable=False,
        default=utcnow,
        index=True,
    )

    plant = db.relationship("Plant", back_populates="care_actions")

    @validates("moisture_before", "moisture_after")
    def validate_moisture(self, key: str, value: float | None) -> float | None:
        if value is None:
            return None
        if isinstance(value, bool):
            raise ValueError(f"{key} must be a numeric value between 0 and 100.")
        num = float(value)
        if num < 0 or num > 100:
            raise ValueError(f"{key} must be between 0 and 100.")
        return round(num, 2)

    def to_dict(self) -> dict:
        return {
            "id": self.id,
            "plant_id": self.plant_id,
            "plant_name": self.plant.name if self.plant else None,
            "action_type": self.action_type,
            "description": self.description,
            "moisture_before": self.moisture_before,
            "moisture_after": self.moisture_after,
            "source": self.source,
            "created_at": self.created_at.isoformat() if self.created_at else None,
        }
