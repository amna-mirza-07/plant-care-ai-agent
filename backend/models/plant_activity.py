from datetime import datetime, timezone
from database.db import db


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


class PlantActivity(db.Model):
    """Chronological record of user-reported plant care and observations."""

    __tablename__ = "plant_activities"

    id = db.Column(db.Integer, primary_key=True)
    plant_id = db.Column(
        db.Integer,
        db.ForeignKey("plants.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    user_id = db.Column(
        db.Integer,
        db.ForeignKey("users.id", ondelete="CASCADE"),
        nullable=True,
        index=True,
    )
    activity_type = db.Column(db.String(40), nullable=False, index=True)
    summary = db.Column(db.String(500), nullable=False)
    details_json = db.Column(db.JSON, nullable=False, default=dict)
    source = db.Column(db.String(32), nullable=False, default="user_reported")
    occurred_at = db.Column(
        db.DateTime(timezone=True),
        nullable=False,
        default=utcnow,
        index=True,
    )
    created_at = db.Column(db.DateTime(timezone=True), nullable=False, default=utcnow)

    plant = db.relationship("Plant", back_populates="activities")

    def to_dict(self) -> dict:
        return {
            "id": self.id,
            "plant_id": self.plant_id,
            "plant_name": self.plant.name if self.plant else None,
            "user_id": self.user_id,
            "activity_type": self.activity_type,
            "summary": self.summary,
            "details": dict(self.details_json or {}),
            "source": self.source,
            "occurred_at": self.occurred_at.isoformat() if self.occurred_at else None,
            "created_at": self.created_at.isoformat() if self.created_at else None,
        }
