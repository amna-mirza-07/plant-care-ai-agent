from datetime import datetime, timezone
from database.db import db


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


class PlantPhoto(db.Model):
    """User-uploaded or demo plant photograph for visual history tracking."""

    __tablename__ = "plant_photos"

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
    filename = db.Column(db.String(120), nullable=False, unique=True, index=True)
    storage_provider = db.Column(db.String(32), nullable=False, default="local")
    storage_bucket = db.Column(db.String(120), nullable=True)
    storage_path = db.Column(db.String(500), nullable=True)
    original_name = db.Column(db.String(255), nullable=True)
    mime_type = db.Column(db.String(64), nullable=False)
    file_size = db.Column(db.Integer, nullable=False)
    caption = db.Column(db.String(300), nullable=True)
    plant_condition = db.Column(db.String(40), nullable=True)
    analysis_type = db.Column(db.String(32), nullable=False, default="none")
    taken_at = db.Column(db.DateTime(timezone=True), nullable=False, default=utcnow, index=True)
    created_at = db.Column(db.DateTime(timezone=True), nullable=False, default=utcnow)

    plant = db.relationship("Plant", back_populates="photos")

    def resolved_url(self) -> str:
        return f"/api/garden/uploads/{self.filename}"

    def to_dict(self, signed_url: str | None = None) -> dict:
        payload = {
            "id": self.id,
            "plant_id": self.plant_id,
            "user_id": self.user_id,
            "filename": self.filename,
            "storage_provider": self.storage_provider or "local",
            "url": self.resolved_url(),
            "original_name": self.original_name,
            "mime_type": self.mime_type,
            "file_size": self.file_size,
            "caption": self.caption,
            "plant_condition": self.plant_condition,
            "analysis_type": self.analysis_type,
            "vision_analyzed": self.analysis_type == "vision",
            "taken_at": self.taken_at.isoformat() if self.taken_at else None,
            "created_at": self.created_at.isoformat() if self.created_at else None,
        }
        if signed_url:
            payload["signed_url"] = signed_url
        return payload
