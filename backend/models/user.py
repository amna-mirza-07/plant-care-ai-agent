from datetime import datetime, timezone
from sqlalchemy import CheckConstraint
from sqlalchemy.orm import validates
from werkzeug.security import check_password_hash, generate_password_hash

from database.db import db


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


class User(db.Model):
    """Registered user account and personal gardening preferences."""

    __tablename__ = "users"
    __table_args__ = (
        CheckConstraint(
            "temp_unit IN ('C', 'F')",
            name="ck_users_temp_unit",
        ),
    )

    id = db.Column(db.Integer, primary_key=True)
    name = db.Column(db.String(120), nullable=False)
    email = db.Column(db.String(254), nullable=False, unique=True, index=True)
    password_hash = db.Column(db.String(255), nullable=False)
    onboarding_completed = db.Column(db.Boolean, nullable=False, default=False)
    temp_unit = db.Column(db.String(8), nullable=False, default="C")
    reminders_enabled = db.Column(db.Boolean, nullable=False, default=True)
    notifications_enabled = db.Column(db.Boolean, nullable=False, default=True)
    reminder_frequency = db.Column(db.String(24), nullable=False, default="daily")
    language = db.Column(db.String(16), nullable=False, default="en")
    growing_region = db.Column(db.String(120), nullable=True)
    space_type = db.Column(db.String(40), nullable=True)
    sunlight_level = db.Column(db.String(40), nullable=True)
    available_space = db.Column(db.String(40), nullable=True)
    experience_level = db.Column(db.String(40), nullable=True)
    preferred_categories = db.Column(db.JSON, nullable=False, default=list)
    care_time = db.Column(db.String(40), nullable=True)
    created_at = db.Column(db.DateTime(timezone=True), nullable=False, default=utcnow)
    updated_at = db.Column(
        db.DateTime(timezone=True),
        nullable=False,
        default=utcnow,
        onupdate=utcnow,
    )

    plants = db.relationship(
        "Plant",
        back_populates="owner",
        cascade="all, delete-orphan",
        passive_deletes=True,
    )
    sessions = db.relationship(
        "UserSession",
        back_populates="user",
        cascade="all, delete-orphan",
        passive_deletes=True,
    )

    @validates("email")
    def validate_and_normalize_email(self, _key: str, value: str) -> str:
        if not isinstance(value, str) or not value.strip():
            raise ValueError("email must be a non-empty string.")
        return value.strip().lower()

    @validates("temp_unit")
    def validate_temp_unit(self, _key: str, value: str) -> str:
        if value not in ("C", "F"):
            raise ValueError("temp_unit must be 'C' or 'F'.")
        return value

    def set_password(self, raw_password: str) -> None:
        if not isinstance(raw_password, str) or not raw_password:
            raise ValueError("Password must be a non-empty string.")
        self.password_hash = generate_password_hash(raw_password)

    def check_password(self, raw_password: str) -> bool:
        if not isinstance(raw_password, str) or not raw_password or not self.password_hash:
            return False
        return check_password_hash(self.password_hash, raw_password)

    def to_dict(self) -> dict:
        """Return only safe user profile fields; never expose password hashes or secrets."""
        return {
            "id": self.id,
            "name": self.name,
            "email": self.email,
            "onboarding_completed": self.onboarding_completed,
            "temp_unit": self.temp_unit,
            "reminders_enabled": self.reminders_enabled,
            "notifications_enabled": self.notifications_enabled,
            "reminder_frequency": self.reminder_frequency,
            "language": self.language,
            "growing_region": self.growing_region,
            "space_type": self.space_type,
            "sunlight_level": self.sunlight_level,
            "available_space": self.available_space,
            "experience_level": self.experience_level,
            "preferred_categories": list(self.preferred_categories or []),
            "care_time": self.care_time,
            "created_at": self.created_at.isoformat() if self.created_at else None,
        }

    def __repr__(self) -> str:
        return f"<User id={self.id}>"
