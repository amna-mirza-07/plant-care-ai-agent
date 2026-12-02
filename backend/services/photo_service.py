from datetime import datetime, timezone
from pathlib import Path
import re
import uuid

from flask import current_app
from werkzeug.datastructures import FileStorage

from database.db import db
from models.plant import Plant
from models.plant_activity import PlantActivity
from models.plant_photo import PlantPhoto
from services.garden_scope import get_owned_personal_plant_or_404
from services.validation import ValidationError, parse_non_empty_string

MAX_PHOTO_BYTES = 5 * 1024 * 1024  # 5 MB
SAFE_FILENAME_REGEX = re.compile(r"^[a-f0-9]{32}\.(?:jpg|jpeg|png|webp|gif)$")

ALLOWED_FORMATS = {
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".png": "image/png",
    ".webp": "image/webp",
    ".gif": "image/gif",
}

VALID_CONDITIONS = {
    "healthy",
    "drooping",
    "yellowing_leaves",
    "brown_tips",
    "pest_signs",
    "recovering",
    "new_growth",
}


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


def get_upload_dir() -> Path:
    configured = current_app.config.get("UPLOAD_FOLDER")
    upload_dir = Path(configured) if configured else Path(current_app.root_path) / "uploads"
    upload_dir.mkdir(parents=True, exist_ok=True)
    return upload_dir.resolve()


def _detect_image_format_from_bytes(header: bytes) -> str | None:
    if header.startswith(b"\xff\xd8\xff"):
        return "jpeg"
    if header.startswith(b"\x89PNG\r\n\x1a\n"):
        return "png"
    if header.startswith((b"GIF87a", b"GIF89a")):
        return "gif"
    if len(header) >= 12 and header[:4] == b"RIFF" and header[8:12] == b"WEBP":
        return "webp"
    return None


def _extension_matches_detected(ext: str, detected: str | None) -> bool:
    if detected is None:
        return False
    if ext in {".jpg", ".jpeg"}:
        return detected == "jpeg"
    if ext == ".png":
        return detected == "png"
    if ext == ".gif":
        return detected == "gif"
    if ext == ".webp":
        return detected == "webp"
    return False


def save_plant_photo(
    plant_id: int,
    user_id: int,
    file_storage: FileStorage | None,
    *,
    caption: str | None = None,
    plant_condition: str | None = None,
) -> tuple[PlantPhoto, Plant]:
    """Validate and save an uploaded photo for an owned personal plant."""
    plant = get_owned_personal_plant_or_404(plant_id, user_id)

    if file_storage is None or not file_storage.filename:
        raise ValidationError("Please choose an image file to upload.")

    original_name = Path(file_storage.filename).name[:255]
    ext = Path(original_name).suffix.lower()
    if ext not in ALLOWED_FORMATS:
        raise ValidationError(
            "Unsupported image type. Please upload a JPG, PNG, WEBP, or GIF photo."
        )

    expected_mime = ALLOWED_FORMATS[ext]
    claimed_mime = (file_storage.mimetype or "").strip().lower()
    if claimed_mime and claimed_mime not in {expected_mime, "application/octet-stream"}:
        if not (ext in {".jpg", ".jpeg"} and claimed_mime == "image/jpg"):
            raise ValidationError("File type does not match a valid image format.")

    raw_bytes = file_storage.read(MAX_PHOTO_BYTES + 1)
    if not raw_bytes:
        raise ValidationError("The uploaded image file is empty.")
    if len(raw_bytes) > MAX_PHOTO_BYTES:
        raise ValidationError("Photo size exceeds the 5 MB limit.", status_code=413)

    detected = _detect_image_format_from_bytes(raw_bytes[:16])
    if not _extension_matches_detected(ext, detected):
        raise ValidationError(
            "The uploaded file does not appear to be a genuine JPG, PNG, WEBP, or GIF image."
        )

    clean_caption = None
    if caption is not None and str(caption).strip():
        clean_caption = parse_non_empty_string(str(caption), "caption", max_len=300)

    clean_condition = None
    if plant_condition is not None and str(plant_condition).strip():
        cand = str(plant_condition).strip().lower()
        if cand not in VALID_CONDITIONS:
            raise ValidationError(
                f"Field 'plant_condition' must be one of: {', '.join(sorted(VALID_CONDITIONS))}."
            )
        clean_condition = cand
        plant.plant_condition = cand

    safe_filename = f"{uuid.uuid4().hex}{ext}"
    upload_dir = get_upload_dir()
    target_path = (upload_dir / safe_filename).resolve()
    if target_path.parent != upload_dir:
        raise ValidationError("Invalid upload path.")

    target_path.write_bytes(raw_bytes)
    now = utcnow()

    photo = PlantPhoto(
        plant_id=plant.id,
        user_id=user_id,
        filename=safe_filename,
        original_name=original_name,
        mime_type=expected_mime,
        file_size=len(raw_bytes),
        caption=clean_caption,
        plant_condition=clean_condition,
        analysis_type="none",
        taken_at=now,
    )
    db.session.add(photo)
    db.session.flush()

    plant.photo_url = f"/api/garden/uploads/{safe_filename}"

    summary = f"Added a new photo for {plant.name}"
    if clean_caption:
        summary += f": {clean_caption}"
    db.session.add(
        PlantActivity(
            plant_id=plant.id,
            user_id=user_id,
            activity_type="photo",
            summary=summary[:500],
            details_json={
                "photo_id": photo.id,
                "url": photo.url if hasattr(photo, "url") else f"/api/garden/uploads/{safe_filename}",
                "caption": clean_caption,
                "plant_condition": clean_condition,
                "vision_analyzed": False,
            },
            source="user_reported",
            occurred_at=now,
        )
    )
    db.session.commit()
    return photo, plant


def list_plant_photos(plant_id: int, user_id: int) -> list[PlantPhoto]:
    get_owned_personal_plant_or_404(plant_id, user_id)
    return (
        PlantPhoto.query.filter_by(plant_id=plant_id, user_id=user_id)
        .order_by(PlantPhoto.taken_at.desc(), PlantPhoto.id.desc())
        .all()
    )


def delete_plant_photo(plant_id: int, photo_id: int, user_id: int) -> int:
    plant = get_owned_personal_plant_or_404(plant_id, user_id)
    photo = PlantPhoto.query.filter_by(
        id=photo_id, plant_id=plant.id, user_id=user_id
    ).first()
    if photo is None:
        raise ValidationError("Photo not found.", status_code=404)

    upload_dir = get_upload_dir()
    file_path = (upload_dir / photo.filename).resolve()
    deleted_filename = photo.filename

    db.session.delete(photo)
    db.session.flush()

    latest_remaining = (
        PlantPhoto.query.filter_by(plant_id=plant.id, user_id=user_id)
        .order_by(PlantPhoto.taken_at.desc(), PlantPhoto.id.desc())
        .first()
    )
    if plant.photo_url == f"/api/garden/uploads/{deleted_filename}":
        plant.photo_url = (
            f"/api/garden/uploads/{latest_remaining.filename}"
            if latest_remaining
            else None
        )

    db.session.commit()

    if file_path.parent == upload_dir and file_path.exists():
        file_path.unlink(missing_ok=True)

    return photo_id


def resolve_authorized_photo_file(
    filename: str, user_id: int | None
) -> tuple[Path, PlantPhoto]:
    """Verify safe filename and owner/demo authorization before serving an uploaded photo."""
    if not SAFE_FILENAME_REGEX.match(filename or ""):
        raise ValidationError("Photo not found.", status_code=404)

    photo = PlantPhoto.query.filter_by(filename=filename).first()
    if photo is None or photo.plant is None:
        raise ValidationError("Photo not found.", status_code=404)

    if not photo.plant.is_demo:
        if user_id is None:
            raise ValidationError("Authentication required.", status_code=401)
        if photo.user_id != user_id or photo.plant.user_id != user_id:
            raise ValidationError("Photo not found.", status_code=404)

    upload_dir = get_upload_dir()
    file_path = (upload_dir / photo.filename).resolve()
    if file_path.parent != upload_dir or not file_path.is_file():
        raise ValidationError("Photo not found.", status_code=404)

    return upload_dir, photo
