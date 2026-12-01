from datetime import datetime, timezone
from sqlalchemy import CheckConstraint, Index
from sqlalchemy.orm import validates
from database.db import db


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


class SensorReading(db.Model):
    __tablename__ = "sensor_readings"
    __table_args__ = (
        CheckConstraint(
            "moisture >= 0 AND moisture <= 100",
            name="ck_sensor_readings_moisture_range",
        ),
        Index("ix_sensor_readings_plant_recorded", "plant_id", "recorded_at"),
    )

    id = db.Column(db.Integer, primary_key=True)
    plant_id = db.Column(
        db.Integer,
        db.ForeignKey("plants.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    moisture = db.Column(db.Float, nullable=False)
    temperature = db.Column(db.Float, nullable=False)
    light_level = db.Column(db.Float, nullable=False)
    source = db.Column(db.String(32), nullable=False, default="real", index=True)
    simulation_id = db.Column(db.String(64), nullable=True, index=True)
    hour_step = db.Column(db.Integer, nullable=True)
    recorded_at = db.Column(
        db.DateTime(timezone=True),
        nullable=False,
        default=utcnow,
        index=True,
    )

    plant = db.relationship("Plant", back_populates="sensor_readings")

    @validates("moisture")
    def validate_moisture(self, _key: str, value: float) -> float:
        if value is None or isinstance(value, bool):
            raise ValueError("moisture must be a numeric value between 0 and 100.")
        num = float(value)
        if num < 0 or num > 100:
            raise ValueError("moisture must be between 0 and 100.")
        return round(num, 2)

    def to_dict(self) -> dict:
        return {
            "id": self.id,
            "plant_id": self.plant_id,
            "moisture": self.moisture,
            "temperature": self.temperature,
            "light_level": self.light_level,
            "source": self.source,
            "simulation_id": self.simulation_id,
            "hour_step": self.hour_step,
            "recorded_at": self.recorded_at.isoformat() if self.recorded_at else None,
        }
