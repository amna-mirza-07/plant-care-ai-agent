from datetime import datetime, timezone
from sqlalchemy import CheckConstraint
from sqlalchemy.orm import validates
from database.db import db


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


class Plant(db.Model):
    __tablename__ = "plants"
    __table_args__ = (
        CheckConstraint(
            "moisture >= 0 AND moisture <= 100",
            name="ck_plants_moisture_range",
        ),
        CheckConstraint(
            "target_moisture_min >= 0 AND target_moisture_min <= 100",
            name="ck_plants_target_min_range",
        ),
        CheckConstraint(
            "target_moisture_max >= 0 AND target_moisture_max <= 100",
            name="ck_plants_target_max_range",
        ),
        CheckConstraint(
            "target_moisture_min <= target_moisture_max",
            name="ck_plants_target_min_le_max",
        ),
        CheckConstraint(
            "health_score >= 0 AND health_score <= 100",
            name="ck_plants_health_score_range",
        ),
    )

    id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(
        db.Integer,
        db.ForeignKey("users.id", ondelete="CASCADE"),
        nullable=True,
        index=True,
    )
    is_demo = db.Column(db.Boolean, nullable=False, default=False, index=True)
    name = db.Column(db.String(120), nullable=False, index=True)
    scientific_name = db.Column(db.String(150), nullable=True)
    plant_type = db.Column(db.String(80), nullable=False, default="Tropical")
    location = db.Column(db.String(120), nullable=False, index=True)
    moisture = db.Column(db.Float, nullable=False)
    target_moisture_min = db.Column(db.Float, nullable=False, default=40.0)
    target_moisture_max = db.Column(db.Float, nullable=False, default=70.0)
    temperature = db.Column(db.Float, nullable=False, default=22.0)
    light_hours = db.Column(db.Float, nullable=False, default=5.0)
    health_score = db.Column(db.Integer, nullable=False, default=90)
    status = db.Column(db.String(40), nullable=False, default="Healthy", index=True)
    watering_frequency = db.Column(db.Integer, nullable=False, default=5)
    last_watered = db.Column(db.DateTime(timezone=True), nullable=True)
    photo_url = db.Column(db.String(500), nullable=True)
    environment = db.Column(db.String(40), nullable=False, default="indoor")
    pot_or_area = db.Column(db.String(120), nullable=True)
    soil_type = db.Column(db.String(80), nullable=True)
    soil_condition = db.Column(db.String(32), nullable=False, default="not_checked")
    sunlight_exposure = db.Column(db.String(40), nullable=False, default="bright_indirect")
    temperature_known = db.Column(db.Boolean, nullable=False, default=False)
    plant_condition = db.Column(db.String(40), nullable=False, default="healthy")
    care_notes = db.Column(db.Text, nullable=True)
    last_soil_check_at = db.Column(db.DateTime(timezone=True), nullable=True)
    created_at = db.Column(db.DateTime(timezone=True), nullable=False, default=utcnow)
    updated_at = db.Column(
        db.DateTime(timezone=True),
        nullable=False,
        default=utcnow,
        onupdate=utcnow,
    )

    owner = db.relationship("User", back_populates="plants")
    sensor_readings = db.relationship(
        "SensorReading",
        back_populates="plant",
        cascade="all, delete-orphan",
        passive_deletes=True,
        order_by="desc(SensorReading.recorded_at)",
    )
    agent_memories = db.relationship(
        "AgentMemory",
        back_populates="plant",
        cascade="all, delete-orphan",
        passive_deletes=True,
        order_by="desc(AgentMemory.created_at)",
    )
    care_actions = db.relationship(
        "CareAction",
        back_populates="plant",
        cascade="all, delete-orphan",
        passive_deletes=True,
        order_by="desc(CareAction.created_at)",
    )
    alerts = db.relationship(
        "Alert",
        back_populates="plant",
        cascade="all, delete-orphan",
        passive_deletes=True,
        order_by="desc(Alert.created_at)",
    )
    photos = db.relationship(
        "PlantPhoto",
        back_populates="plant",
        cascade="all, delete-orphan",
        passive_deletes=True,
        order_by="desc(PlantPhoto.taken_at)",
    )
    activities = db.relationship(
        "PlantActivity",
        back_populates="plant",
        cascade="all, delete-orphan",
        passive_deletes=True,
        order_by="desc(PlantActivity.occurred_at)",
    )

    @validates("moisture", "target_moisture_min", "target_moisture_max")
    def validate_moisture_fields(self, key: str, value: float) -> float:
        if value is None or isinstance(value, bool):
            raise ValueError(f"{key} must be a numeric value between 0 and 100.")
        num = float(value)
        if num < 0 or num > 100:
            raise ValueError(f"{key} must be between 0 and 100.")
        return round(num, 2)

    @validates("health_score")
    def validate_health_score(self, _key: str, value: int) -> int:
        if value is None or isinstance(value, bool):
            raise ValueError("health_score must be an integer between 0 and 100.")
        score = int(value)
        if score < 0 or score > 100:
            raise ValueError("health_score must be between 0 and 100.")
        return score

    def to_dict(self) -> dict:
        return {
            "id": self.id,
            "user_id": self.user_id,
            "is_demo": bool(self.is_demo),
            "name": self.name,
            "scientific_name": self.scientific_name,
            "plant_type": self.plant_type,
            "location": self.location,
            "moisture": self.moisture,
            "target_moisture_min": self.target_moisture_min,
            "target_moisture_max": self.target_moisture_max,
            "temperature": self.temperature,
            "light_hours": self.light_hours,
            "health_score": self.health_score,
            "status": self.status,
            "watering_frequency": self.watering_frequency,
            "last_watered": self.last_watered.isoformat() if self.last_watered else None,
            "photo_url": self.photo_url,
            "environment": self.environment,
            "pot_or_area": self.pot_or_area,
            "soil_type": self.soil_type,
            "soil_condition": self.soil_condition,
            "sunlight_exposure": self.sunlight_exposure,
            "temperature_known": bool(self.temperature_known),
            "plant_condition": self.plant_condition,
            "care_notes": self.care_notes,
            "last_soil_check_at": (
                self.last_soil_check_at.isoformat() if self.last_soil_check_at else None
            ),
            "created_at": self.created_at.isoformat() if self.created_at else None,
            "updated_at": self.updated_at.isoformat() if self.updated_at else None,
        }
