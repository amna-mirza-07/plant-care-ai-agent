from datetime import datetime, timezone
from database.db import db


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


class Alert(db.Model):
    __tablename__ = "alerts"

    id = db.Column(db.Integer, primary_key=True)
    plant_id = db.Column(
        db.Integer,
        db.ForeignKey("plants.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    alert_type = db.Column(db.String(64), nullable=False, index=True)
    message = db.Column(db.String(500), nullable=False)
    severity = db.Column(db.String(32), nullable=False, default="medium", index=True)
    is_resolved = db.Column(db.Boolean, nullable=False, default=False, index=True)
    created_at = db.Column(
        db.DateTime(timezone=True),
        nullable=False,
        default=utcnow,
        index=True,
    )

    plant = db.relationship("Plant", back_populates="alerts")

    def to_dict(self) -> dict:
        return {
            "id": self.id,
            "plant_id": self.plant_id,
            "plant_name": self.plant.name if self.plant else None,
            "alert_type": self.alert_type,
            "message": self.message,
            "severity": self.severity,
            "is_resolved": self.is_resolved,
            "created_at": self.created_at.isoformat() if self.created_at else None,
        }
