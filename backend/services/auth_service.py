from datetime import datetime, timedelta, timezone
from functools import wraps
import hashlib
import hmac
import re
import secrets

from flask import Response, current_app, g, jsonify, request, session
from sqlalchemy.exc import IntegrityError
from werkzeug.security import check_password_hash, generate_password_hash

from database.db import db
from models.user import User
from models.user_session import UserSession
from services.validation import ValidationError, parse_non_empty_string, require_json_dict

EMAIL_REGEX = re.compile(
    r"^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?"
    r"(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$"
)
VALID_TEMP_UNITS = {"C", "F"}
VALID_SPACE_TYPES = {"indoor", "balcony", "rooftop", "outdoor", "farm"}
VALID_SUNLIGHT_LEVELS = {"low", "medium", "partial_shade", "bright_indirect", "full_sun"}
VALID_AVAILABLE_SPACES = {"small", "medium", "large", "acreage"}
VALID_EXPERIENCE_LEVELS = {"beginner", "intermediate", "experienced"}
VALID_CARE_TIMES = {"low", "moderate", "high", "minimal", "weekly", "daily"}
VALID_PLANT_CATEGORIES = {
    "indoor",
    "outdoor",
    "flowering",
    "vegetables",
    "fruits",
    "herbs",
    "low_maintenance",
}
VALID_LANGUAGES = {"en", "en-us", "en-gb"}
VALID_REMINDER_FREQUENCIES = {"daily", "every_other_day", "weekly", "as_needed"}
PASSWORD_MIN_LENGTH = 8
PASSWORD_MAX_LENGTH = 128

# Used when a login email is unknown so password-check timing matches valid accounts.
_DUMMY_PASSWORD_HASH = generate_password_hash("dummy-timing-guard-123")


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


def _hash_session_token(raw_token: str) -> str:
    return hashlib.sha256(raw_token.encode("utf-8")).hexdigest()


def normalize_and_validate_email(value) -> str:
    if not isinstance(value, str) or not value.strip():
        raise ValidationError("A valid email address is required.")
    normalized = value.strip().lower()
    if len(normalized) > 254 or not EMAIL_REGEX.match(normalized):
        raise ValidationError("Please enter a valid email address.")
    return normalized


def validate_password(value) -> str:
    if not isinstance(value, str):
        raise ValidationError("Field 'password' must be a string.")
    if len(value) < PASSWORD_MIN_LENGTH or len(value) > PASSWORD_MAX_LENGTH:
        raise ValidationError(
            f"Password must be between {PASSWORD_MIN_LENGTH} and {PASSWORD_MAX_LENGTH} characters."
        )
    if not value.strip() or any(ord(ch) < 32 for ch in value):
        raise ValidationError("Password contains invalid whitespace or control characters.")
    has_letter = any(ch.isalpha() for ch in value)
    has_digit = any(ch.isdigit() for ch in value)
    if not (has_letter and has_digit):
        raise ValidationError("Password must include at least one letter and one number.")
    return value


def _parse_optional_bool(value, field_name: str, default: bool) -> bool:
    if value is None:
        return default
    if not isinstance(value, bool):
        raise ValidationError(f"Field '{field_name}' must be a boolean.")
    return value


def ensure_session_csrf_token() -> str:
    """Return the active session CSRF token or issue a fresh one in the session cookie."""
    existing = session.get("csrf_token")
    if isinstance(existing, str) and existing.strip():
        return existing
    token = secrets.token_urlsafe(32)
    session["csrf_token"] = token
    session.modified = True
    return token


def create_auth_session(user: User) -> str:
    """Create a fresh server-tracked session and rotate cookie + CSRF tokens."""
    session.clear()

    raw_sid = secrets.token_urlsafe(32)
    csrf_token = secrets.token_urlsafe(32)
    ttl_seconds = int(current_app.config.get("SESSION_TTL_SECONDS", 86400))
    now = utcnow()

    auth_session = UserSession(
        user_id=user.id,
        session_token_hash=_hash_session_token(raw_sid),
        created_at=now,
        expires_at=now + timedelta(seconds=ttl_seconds),
    )
    db.session.add(auth_session)
    db.session.commit()

    session.permanent = True
    session["sid"] = raw_sid
    session["uid"] = user.id
    session["csrf_token"] = csrf_token
    session.modified = True

    g._auth_checked = True
    g.current_user = user
    g.current_auth_session = auth_session
    return csrf_token


def register_user(payload: dict) -> tuple[User, str]:
    data = require_json_dict(payload)

    name = parse_non_empty_string(data.get("name"), "name", max_len=120)
    email = normalize_and_validate_email(data.get("email"))
    password = validate_password(data.get("password"))

    temp_unit = data.get("temp_unit", "C")
    if not isinstance(temp_unit, str) or temp_unit.strip().upper() not in VALID_TEMP_UNITS:
        raise ValidationError("Field 'temp_unit' must be 'C' or 'F'.")
    temp_unit = temp_unit.strip().upper()

    reminders_enabled = _parse_optional_bool(
        data.get("reminders_enabled"), "reminders_enabled", True
    )

    growing_region = data.get("growing_region")
    if growing_region is not None:
        if not isinstance(growing_region, str):
            raise ValidationError("Field 'growing_region' must be a string.")
        growing_region = growing_region.strip()[:120] or None

    space_type = data.get("space_type")
    if space_type is not None:
        if not isinstance(space_type, str) or space_type.strip().lower() not in VALID_SPACE_TYPES:
            raise ValidationError(
                "Field 'space_type' must be one of: indoor, balcony, rooftop, outdoor, farm."
            )
        space_type = space_type.strip().lower()

    if User.query.filter_by(email=email).first() is not None:
        raise ValidationError("An account with this email already exists.", status_code=409)

    user = User(
        name=name,
        email=email,
        onboarding_completed=False,
        temp_unit=temp_unit,
        reminders_enabled=reminders_enabled,
        growing_region=growing_region,
        space_type=space_type,
        preferred_categories=[],
    )
    user.set_password(password)

    try:
        db.session.add(user)
        db.session.commit()
    except IntegrityError as exc:
        db.session.rollback()
        raise ValidationError(
            "An account with this email already exists.", status_code=409
        ) from exc

    csrf_token = create_auth_session(user)
    return user, csrf_token


def login_user(payload: dict) -> tuple[User, str]:
    data = require_json_dict(payload)
    raw_email = data.get("email")
    raw_password = data.get("password")

    if not isinstance(raw_email, str) or not raw_email.strip():
        raise ValidationError("Email and password are required.")
    if not isinstance(raw_password, str) or not raw_password:
        raise ValidationError("Email and password are required.")

    normalized_email = raw_email.strip().lower()
    user = User.query.filter_by(email=normalized_email).first()

    if user is None:
        check_password_hash(_DUMMY_PASSWORD_HASH, raw_password)
        raise ValidationError("Invalid email or password.", status_code=401)

    if not user.check_password(raw_password):
        raise ValidationError("Invalid email or password.", status_code=401)

    csrf_token = create_auth_session(user)
    return user, csrf_token


def get_authenticated_context() -> tuple[User, UserSession] | None:
    """Resolve the active server-verified user and session from the Flask session cookie."""
    if getattr(g, "_auth_checked", False):
        user = getattr(g, "current_user", None)
        auth_session = getattr(g, "current_auth_session", None)
        if user is not None and auth_session is not None:
            return user, auth_session
        return None

    g._auth_checked = True
    g.current_user = None
    g.current_auth_session = None

    raw_sid = session.get("sid")
    uid = session.get("uid")
    if not isinstance(raw_sid, str) or not raw_sid:
        return None
    if not isinstance(uid, int) or isinstance(uid, bool):
        return None

    sid_hash = _hash_session_token(raw_sid)
    auth_session = UserSession.query.filter_by(
        session_token_hash=sid_hash,
        user_id=uid,
    ).first()

    if auth_session is None or not auth_session.is_active():
        return None

    user = db.session.get(User, uid)
    if user is None:
        return None

    g.current_user = user
    g.current_auth_session = auth_session
    return user, auth_session


def logout_current_session() -> None:
    """Revoke the current server-side session and clear Flask cookie data."""
    context = get_authenticated_context()
    if context is not None:
        _user, auth_session = context
        auth_session.revoked_at = utcnow()
        db.session.commit()

    session.clear()
    g._auth_checked = True
    g.current_user = None
    g.current_auth_session = None


def clear_session_cookie(response: Response) -> Response:
    cookie_name = current_app.config.get("SESSION_COOKIE_NAME", "plant_care_session")
    response.delete_cookie(
        cookie_name,
        path=current_app.config.get("SESSION_COOKIE_PATH", "/"),
        domain=current_app.config.get("SESSION_COOKIE_DOMAIN"),
        secure=bool(current_app.config.get("SESSION_COOKIE_SECURE", False)),
        httponly=bool(current_app.config.get("SESSION_COOKIE_HTTPONLY", True)),
        samesite=current_app.config.get("SESSION_COOKIE_SAMESITE", "Lax"),
    )
    return response


def login_required(fn):
    @wraps(fn)
    def wrapper(*args, **kwargs):
        context = get_authenticated_context()
        if context is None:
            cookie_name = current_app.config.get("SESSION_COOKIE_NAME", "plant_care_session")
            had_auth_session = ("sid" in session or "uid" in session) or bool(
                request.cookies.get(cookie_name) and not session.get("csrf_token")
            )
            if "sid" in session or "uid" in session:
                session.pop("sid", None)
                session.pop("uid", None)
                session.modified = True
            resp = jsonify({"success": False, "error": "Authentication required."})
            resp.status_code = 401
            if had_auth_session:
                clear_session_cookie(resp)
            return resp
        return fn(*args, **kwargs)

    return wrapper


def enforce_csrf_for_authenticated_request():
    """Require a matching X-CSRF-Token header on state-changing authenticated requests."""
    if request.method in {"GET", "HEAD", "OPTIONS", "TRACE"}:
        return None
    if not request.path.startswith("/api/"):
        return None
    if request.path in {"/api/auth/login", "/api/auth/register"}:
        return None

    if get_authenticated_context() is None:
        return None

    provided = request.headers.get("X-CSRF-Token", "")
    expected = session.get("csrf_token", "")
    if (
        not isinstance(provided, str)
        or not isinstance(expected, str)
        or not provided
        or not expected
        or not hmac.compare_digest(provided, expected)
    ):
        return jsonify({"success": False, "error": "Invalid or missing CSRF token."}), 403
    return None


def _reject_unexpected_fields(data: dict, allowed_fields: set[str], context_label: str) -> None:
    unexpected = sorted(set(data.keys()) - allowed_fields)
    if unexpected:
        raise ValidationError(
            f"Unexpected fields in {context_label}: {', '.join(unexpected)}."
        )


def _validate_enum_field(
    value,
    field_name: str,
    allowed: set[str],
    *,
    allow_none: bool = True,
) -> str | None:
    if value is None:
        if allow_none:
            return None
        raise ValidationError(f"Field '{field_name}' is required.")
    if not isinstance(value, str) or not value.strip():
        raise ValidationError(f"Field '{field_name}' must be a non-empty string.")
    normalized = value.strip().lower()
    if normalized not in allowed:
        raise ValidationError(
            f"Field '{field_name}' must be one of: {', '.join(sorted(allowed))}."
        )
    return normalized


def update_growing_profile(user: User, payload: dict) -> User:
    data = require_json_dict(payload)
    allowed = {
        "growing_region",
        "space_type",
        "sunlight_level",
        "available_space",
        "experience_level",
        "preferred_categories",
        "care_time",
    }
    _reject_unexpected_fields(data, allowed, "growing profile")

    if "growing_region" in data:
        raw_region = data["growing_region"]
        if raw_region is None:
            user.growing_region = None
        elif not isinstance(raw_region, str):
            raise ValidationError("Field 'growing_region' must be a string.")
        else:
            cleaned = raw_region.strip()
            if len(cleaned) > 120:
                raise ValidationError("Field 'growing_region' exceeds 120 characters.")
            user.growing_region = cleaned or None

    if "space_type" in data:
        user.space_type = _validate_enum_field(
            data["space_type"], "space_type", VALID_SPACE_TYPES
        )
    if "sunlight_level" in data:
        user.sunlight_level = _validate_enum_field(
            data["sunlight_level"], "sunlight_level", VALID_SUNLIGHT_LEVELS
        )
    if "available_space" in data:
        user.available_space = _validate_enum_field(
            data["available_space"], "available_space", VALID_AVAILABLE_SPACES
        )
    if "experience_level" in data:
        user.experience_level = _validate_enum_field(
            data["experience_level"], "experience_level", VALID_EXPERIENCE_LEVELS
        )
    if "care_time" in data:
        user.care_time = _validate_enum_field(
            data["care_time"], "care_time", VALID_CARE_TIMES
        )

    if "preferred_categories" in data:
        raw_cats = data["preferred_categories"]
        if raw_cats is None:
            user.preferred_categories = []
        elif not isinstance(raw_cats, list):
            raise ValidationError("Field 'preferred_categories' must be a list.")
        else:
            cleaned_cats: list[str] = []
            seen: set[str] = set()
            for item in raw_cats:
                cat = _validate_enum_field(
                    item,
                    "preferred_categories[]",
                    VALID_PLANT_CATEGORIES,
                    allow_none=False,
                )
                if cat not in seen:
                    seen.add(cat)
                    cleaned_cats.append(cat)
            user.preferred_categories = cleaned_cats

    # Apply safe defaults for unset fields
    if user.available_space is None:
        user.available_space = "medium"
    if user.experience_level is None:
        user.experience_level = "beginner"
    if user.care_time is None:
        user.care_time = "moderate"
    if user.preferred_categories is None:
        user.preferred_categories = []

    db.session.commit()
    return user


def update_user_preferences(user: User, payload: dict) -> User:
    data = require_json_dict(payload)
    if not data:
        raise ValidationError("At least one preference field is required.")
    allowed = {
        "temp_unit",
        "reminders_enabled",
        "notifications_enabled",
        "reminder_frequency",
        "language",
    }
    _reject_unexpected_fields(data, allowed, "preferences")

    if "temp_unit" in data:
        raw_unit = data["temp_unit"]
        if not isinstance(raw_unit, str) or raw_unit.strip().upper() not in VALID_TEMP_UNITS:
            raise ValidationError("Field 'temp_unit' must be 'C' or 'F'.")
        user.temp_unit = raw_unit.strip().upper()

    if "reminders_enabled" in data:
        if not isinstance(data["reminders_enabled"], bool):
            raise ValidationError("Field 'reminders_enabled' must be a boolean.")
        user.reminders_enabled = data["reminders_enabled"]

    if "notifications_enabled" in data:
        if not isinstance(data["notifications_enabled"], bool):
            raise ValidationError("Field 'notifications_enabled' must be a boolean.")
        user.notifications_enabled = data["notifications_enabled"]

    if "reminder_frequency" in data:
        user.reminder_frequency = _validate_enum_field(
            data["reminder_frequency"],
            "reminder_frequency",
            VALID_REMINDER_FREQUENCIES,
            allow_none=False,
        )

    if "language" in data:
        user.language = _validate_enum_field(
            data["language"],
            "language",
            VALID_LANGUAGES,
            allow_none=False,
        )

    db.session.commit()
    return user
