from datetime import timedelta
import os
import secrets
from pathlib import Path
from urllib.parse import parse_qsl, urlencode, urlsplit, urlunsplit
from dotenv import load_dotenv

BASE_DIR = Path(__file__).resolve().parent
load_dotenv(BASE_DIR / ".env")


def _parse_bool_env(name: str, default: bool) -> bool:
    raw = os.getenv(name)
    if raw is None or not raw.strip():
        return default
    normalized = raw.strip().lower()
    if normalized in {"1", "true", "yes", "on"}:
        return True
    if normalized in {"0", "false", "no", "off"}:
        return False
    return default


def _has_explicit_secret_key() -> bool:
    raw = (os.getenv("SECRET_KEY") or "").strip()
    return bool(raw and raw != "your_secret_key_here")


def _resolve_secret_key() -> str:
    raw = (os.getenv("SECRET_KEY") or "").strip()
    if not raw or raw == "your_secret_key_here":
        return secrets.token_hex(32)
    return raw


def _resolve_samesite(raw: str | None) -> str:
    value = (raw or "Lax").strip().capitalize()
    if value in {"Lax", "Strict", "None"}:
        return value
    return "Lax"


def _resolve_cors_origins(is_production: bool | None = None, raw_origins: str | None = None) -> list[str]:
    """Allow explicit configured origins; fall back to local dev defaults outside production."""
    if is_production is None:
        is_production = os.getenv("FLASK_ENV", "development").strip().lower() == "production"

    raw_value = os.getenv("CORS_ORIGINS", "") if raw_origins is None else raw_origins
    origins = [
        origin.strip().rstrip("/")
        for origin in raw_value.split(",")
        if origin.strip() and origin.strip() != "*"
    ]
    if is_production:
        return origins

    if origins:
        return origins

    return [
        "http://localhost:5173",
        "http://127.0.0.1:5173",
        "http://localhost:4173",
        "http://127.0.0.1:4173",
    ]


def _resolve_upload_folder(raw_folder: str | None) -> str:
    """Resolve relative upload directory paths against backend/ for consistent persistence."""
    if not raw_folder or not raw_folder.strip():
        return str(BASE_DIR / "uploads")
    path = Path(raw_folder.strip())
    if not path.is_absolute():
        path = (BASE_DIR / path).resolve()
    return str(path)


def _resolve_supabase_secret_key(raw_key: str | None = None) -> str:
    """Resolve backend Supabase secret key (supports sb_secret_... and legacy service_role keys)."""
    if raw_key is not None:
        candidate = str(raw_key).strip()
    else:
        candidate = (
            os.getenv("SUPABASE_SECRET_KEY") or os.getenv("SUPABASE_SERVICE_ROLE_KEY") or ""
        ).strip()

    if candidate in {
        "your_supabase_service_role_key_here",
        "your_supabase_secret_key_here",
    }:
        return ""
    if candidate.startswith("sb_publishable_"):
        raise ValueError(
            "Publishable Supabase keys (sb_publishable_...) cannot be used on the backend; "
            "configure your secret key (sb_secret_...) instead."
        )
    return candidate


def _resolve_photo_storage(
    is_production: bool | None = None,
    raw_provider: str | None = None,
    supabase_configured: bool = False,
) -> str:
    """Resolve photo storage backend ('local' for dev, 'supabase' for production storage)."""
    if is_production is None:
        is_production = os.getenv("FLASK_ENV", "development").strip().lower() == "production"

    raw = (os.getenv("PHOTO_STORAGE", "") if raw_provider is None else raw_provider).strip().lower()
    if raw in {"local", "supabase"}:
        return raw
    if raw:
        raise ValueError(
            f"Unsupported PHOTO_STORAGE provider '{raw}'. Expected 'local' or 'supabase'."
        )
    if is_production and supabase_configured:
        return "supabase"
    return "local"


def _resolve_database_url(raw_url: str | None) -> str:
    """Normalize SQLite and Supabase/Render PostgreSQL (direct & Session Pooler) URLs safely."""
    default_path = (BASE_DIR / "plant_care.db").as_posix()
    if not raw_url or not str(raw_url).strip():
        return f"sqlite:///{default_path}"

    cleaned = str(raw_url).strip()

    if cleaned.startswith("sqlite:///") and not cleaned.startswith("sqlite:////"):
        relative_part = cleaned.removeprefix("sqlite:///")
        if relative_part == ":memory:":
            return cleaned
        resolved = (BASE_DIR / relative_part).resolve().as_posix()
        return f"sqlite:///{resolved}"

    if cleaned.startswith("postgres://"):
        cleaned = "postgresql://" + cleaned[len("postgres://") :]

    if cleaned.startswith("postgresql"):
        parts = urlsplit(cleaned)
        host = (parts.hostname or "").lower()
        params = parse_qsl(parts.query, keep_blank_values=True)
        param_keys = {k.lower() for k, _ in params}
        is_supabase_host = host.endswith(".supabase.co") or host.endswith(".supabase.com")
        if is_supabase_host and "sslmode" not in param_keys:
            params.append(("sslmode", "require"))
            cleaned = urlunsplit(
                (parts.scheme, parts.netloc, parts.path, urlencode(params), parts.fragment)
            )
        return cleaned

    return cleaned


class Config:
    """Flask application configuration loaded from backend/.env."""

    FLASK_ENV = os.getenv("FLASK_ENV", "development").strip().lower()
    IS_PRODUCTION = FLASK_ENV == "production"
    DEBUG = FLASK_ENV == "development"
    HAS_EXPLICIT_SECRET_KEY = _has_explicit_secret_key()
    SECRET_KEY = _resolve_secret_key()
    SQLALCHEMY_DATABASE_URI = _resolve_database_url(os.getenv("DATABASE_URL"))
    SQLALCHEMY_TRACK_MODIFICATIONS = False
    SQLALCHEMY_ENGINE_OPTIONS = (
        {
            "pool_pre_ping": True,
            "pool_recycle": 300,
        }
        if not SQLALCHEMY_DATABASE_URI.startswith("sqlite")
        else {}
    )

    UPLOAD_FOLDER = _resolve_upload_folder(os.getenv("UPLOAD_FOLDER"))
    SUPABASE_URL = (os.getenv("SUPABASE_URL") or "").strip().rstrip("/")
    SUPABASE_SERVICE_ROLE_KEY = _resolve_supabase_secret_key()
    SUPABASE_STORAGE_BUCKET = (os.getenv("SUPABASE_STORAGE_BUCKET") or "plant-photos").strip()
    SUPABASE_SIGNED_URL_TTL_SECONDS = max(
        60, int(os.getenv("SUPABASE_SIGNED_URL_TTL_SECONDS", "3600"))
    )
    PHOTO_STORAGE = _resolve_photo_storage(
        IS_PRODUCTION,
        supabase_configured=bool(
            SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY and SUPABASE_STORAGE_BUCKET
        ),
    )

    PORT = int(os.getenv("PORT", "5000"))

    SESSION_TTL_SECONDS = int(os.getenv("SESSION_TTL_SECONDS", "86400"))
    PERMANENT_SESSION_LIFETIME = timedelta(seconds=SESSION_TTL_SECONDS)
    SESSION_REFRESH_EACH_REQUEST = False
    SESSION_COOKIE_NAME = os.getenv("SESSION_COOKIE_NAME", "plant_care_session")
    SESSION_COOKIE_HTTPONLY = True
    SESSION_COOKIE_SAMESITE = _resolve_samesite(os.getenv("SESSION_COOKIE_SAMESITE", "Lax"))
    SESSION_COOKIE_SECURE = _parse_bool_env("SESSION_COOKIE_SECURE", default=IS_PRODUCTION)
    SESSION_COOKIE_PATH = "/"

    CORS_ORIGINS = _resolve_cors_origins(IS_PRODUCTION)
    DEMO_READ_ONLY = _parse_bool_env("DEMO_READ_ONLY", default=True)
