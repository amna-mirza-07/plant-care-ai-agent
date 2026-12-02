from datetime import timedelta
import os
import secrets
from pathlib import Path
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


def _resolve_cors_origins() -> list[str]:
    default_origins = (
        "http://localhost:5173,"
        "http://127.0.0.1:5173,"
        "http://192.168.0.110:5173,"
        "http://localhost:4173,"
        "http://127.0.0.1:4173,"
        "http://192.168.0.110:4173"
    )
    origins = [
        origin.strip()
        for origin in os.getenv("CORS_ORIGINS", default_origins).split(",")
        if origin.strip() and origin.strip() != "*"
    ]
    return origins or [
        "http://localhost:5173",
        "http://127.0.0.1:5173",
        "http://192.168.0.110:5173",
        "http://localhost:4173",
        "http://127.0.0.1:4173",
        "http://192.168.0.110:4173",
    ]


def _resolve_database_url(raw_url: str | None) -> str:
    """Resolve relative SQLite URLs against backend/ for consistent persistence."""
    default_path = (BASE_DIR / "plant_care.db").as_posix()
    if not raw_url:
        return f"sqlite:///{default_path}"

    if raw_url.startswith("sqlite:///") and not raw_url.startswith("sqlite:////"):
        relative_part = raw_url.removeprefix("sqlite:///")
        if relative_part == ":memory:":
            return raw_url
        resolved = (BASE_DIR / relative_part).resolve().as_posix()
        return f"sqlite:///{resolved}"

    return raw_url


class Config:
    """Flask application configuration loaded from backend/.env."""

    FLASK_ENV = os.getenv("FLASK_ENV", "development").strip().lower()
    IS_PRODUCTION = FLASK_ENV == "production"
    DEBUG = FLASK_ENV == "development"
    SECRET_KEY = _resolve_secret_key()
    SQLALCHEMY_DATABASE_URI = _resolve_database_url(os.getenv("DATABASE_URL"))
    SQLALCHEMY_TRACK_MODIFICATIONS = False
    PORT = int(os.getenv("PORT", "5000"))

    SESSION_TTL_SECONDS = int(os.getenv("SESSION_TTL_SECONDS", "86400"))
    PERMANENT_SESSION_LIFETIME = timedelta(seconds=SESSION_TTL_SECONDS)
    SESSION_REFRESH_EACH_REQUEST = False
    SESSION_COOKIE_NAME = os.getenv("SESSION_COOKIE_NAME", "plant_care_session")
    SESSION_COOKIE_HTTPONLY = True
    SESSION_COOKIE_SAMESITE = _resolve_samesite(os.getenv("SESSION_COOKIE_SAMESITE", "Lax"))
    SESSION_COOKIE_SECURE = _parse_bool_env("SESSION_COOKIE_SECURE", default=IS_PRODUCTION)
    SESSION_COOKIE_PATH = "/"

    CORS_ORIGINS = _resolve_cors_origins()
    DEMO_READ_ONLY = _parse_bool_env("DEMO_READ_ONLY", default=True)
