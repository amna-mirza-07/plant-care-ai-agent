import os
import secrets
from pathlib import Path
from dotenv import load_dotenv

BASE_DIR = Path(__file__).resolve().parent
load_dotenv(BASE_DIR / ".env")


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

    FLASK_ENV = os.getenv("FLASK_ENV", "development")
    DEBUG = FLASK_ENV == "development"
    SECRET_KEY = os.getenv("SECRET_KEY") or secrets.token_hex(32)
    SQLALCHEMY_DATABASE_URI = _resolve_database_url(os.getenv("DATABASE_URL"))
    SQLALCHEMY_TRACK_MODIFICATIONS = False
    PORT = int(os.getenv("PORT", "5000"))
    CORS_ORIGINS = [
        origin.strip()
        for origin in os.getenv(
            "CORS_ORIGINS", "http://localhost:5173,http://127.0.0.1:5173"
        ).split(",")
        if origin.strip()
    ]
