from datetime import datetime, timezone
from database.db import db


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


def _as_utc(dt: datetime) -> datetime:
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


class UserSession(db.Model):
    """Server-side session tracking for immediate logout invalidation and fixation defense."""

    __tablename__ = "user_sessions"

    id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(
        db.Integer,
        db.ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    session_token_hash = db.Column(db.String(64), nullable=False, unique=True, index=True)
    created_at = db.Column(db.DateTime(timezone=True), nullable=False, default=utcnow)
    expires_at = db.Column(db.DateTime(timezone=True), nullable=False, index=True)
    revoked_at = db.Column(db.DateTime(timezone=True), nullable=True, index=True)

    user = db.relationship("User", back_populates="sessions")

    def is_active(self, now: datetime | None = None) -> bool:
        current = _as_utc(now or utcnow())
        if self.revoked_at is not None:
            return False
        return _as_utc(self.expires_at) > current

    def __repr__(self) -> str:
        return f"<UserSession id={self.id} user_id={self.user_id}>"
