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


def _get_photo_storage_provider() -> str:
    provider = str(current_app.config.get("PHOTO_STORAGE") or "local").strip().lower()
    if provider not in {"local", "supabase"}:
        raise ValidationError("Unsupported photo storage configuration.", status_code=500)
    return provider


def _get_supabase_credentials() -> tuple[str, str, str]:
    supabase_url = str(current_app.config.get("SUPABASE_URL") or "").strip().rstrip("/")
    service_role_key = str(current_app.config.get("SUPABASE_SERVICE_ROLE_KEY") or "").strip()
    bucket_name = str(current_app.config.get("SUPABASE_STORAGE_BUCKET") or "").strip()
    if service_role_key.startswith("sb_publishable_"):
        raise ValidationError(
            "Invalid backend storage key type. Configure a Supabase secret key (sb_secret_...).",
            status_code=500,
        )
    if not (supabase_url and service_role_key and bucket_name):
        raise ValidationError(
            "Cloud photo storage is not configured on the server.",
            status_code=503,
        )
    return supabase_url, service_role_key, bucket_name


def _get_supabase_client():
    custom_client = current_app.config.get("SUPABASE_CLIENT")
    if custom_client is not None:
        return custom_client
    supabase_url, service_role_key, _bucket = _get_supabase_credentials()
    try:
        from supabase import create_client  # noqa: PLC0415

        return create_client(supabase_url, service_role_key)
    except ImportError as exc:
        raise ValidationError(
            "Cloud photo storage dependency is missing on the server.",
            status_code=503,
        ) from exc


def _ensure_private_bucket(client, bucket_name: str, supabase_url: str) -> None:
    """Verify the configured private Supabase Storage bucket exists or create it privately."""
    verified = current_app.extensions.setdefault("verified_supabase_buckets", set())
    cache_key = (supabase_url, bucket_name)
    if cache_key in verified:
        return

    try:
        client.storage.get_bucket(bucket_name)
        verified.add(cache_key)
        return
    except Exception as get_exc:
        msg = str(get_exc).lower()
        if "not found" not in msg and "404" not in msg and "does not exist" not in msg:
            # If the bucket already exists or permissions restrict get_bucket, allow upload to decide.
            verified.add(cache_key)
            return

    try:
        client.storage.create_bucket(bucket_name, options={"public": False})
        verified.add(cache_key)
    except Exception as create_exc:
        if "already exists" in str(create_exc).lower():
            verified.add(cache_key)
            return
        raise ValidationError(
            "Unable to access or initialize the private cloud photo bucket.",
            status_code=502,
        ) from create_exc


def _upload_to_supabase(
    raw_bytes: bytes,
    *,
    user_id: int,
    plant_id: int,
    safe_filename: str,
    mime_type: str,
) -> tuple[str, str]:
    """Upload validated image bytes to private Supabase Storage and return (bucket, storage_path)."""
    supabase_url, _service_key, bucket_name = _get_supabase_credentials()
    client = _get_supabase_client()
    storage_path = f"users/{user_id}/plants/{plant_id}/{safe_filename}"

    try:
        _ensure_private_bucket(client, bucket_name, supabase_url)
        client.storage.from_(bucket_name).upload(
            path=storage_path,
            file=raw_bytes,
            file_options={
                "content-type": mime_type,
                "upsert": "false",
            },
        )
    except ValidationError:
        raise
    except Exception as exc:
        current_app.logger.warning("Supabase Storage upload failed for plant_id=%s", plant_id)
        raise ValidationError(
            "Could not upload photo to cloud storage right now. Please try again.",
            status_code=502,
        ) from exc

    return bucket_name, storage_path


def _delete_from_supabase(bucket_name: str | None, storage_path: str | None) -> None:
    """Best-effort deletion of a private Supabase Storage object after DB ownership checks."""
    if not storage_path:
        return
    try:
        _url, _key, default_bucket = _get_supabase_credentials()
        client = _get_supabase_client()
        client.storage.from_(bucket_name or default_bucket).remove([storage_path])
    except Exception:
        current_app.logger.warning("Could not delete Supabase Storage object '%s'.", storage_path)


def create_signed_photo_url(photo: PlantPhoto, expires_in: int | None = None) -> str:
    """Generate a short-lived signed URL for an authorized private Supabase Storage photo."""
    if (photo.storage_provider or "local") != "supabase" or not photo.storage_path:
        return photo.resolved_url()

    supabase_url, _key, default_bucket = _get_supabase_credentials()
    client = _get_supabase_client()
    bucket_name = photo.storage_bucket or default_bucket
    ttl = int(
        expires_in
        if expires_in is not None
        else current_app.config.get("SUPABASE_SIGNED_URL_TTL_SECONDS", 3600)
    )
    ttl = max(60, min(ttl, 86400))

    try:
        res = client.storage.from_(bucket_name).create_signed_url(photo.storage_path, ttl)
    except ValidationError:
        raise
    except Exception as exc:
        current_app.logger.warning("Could not sign Supabase Storage URL for photo_id=%s", photo.id)
        raise ValidationError(
            "Could not generate secure photo access URL.",
            status_code=502,
        ) from exc

    raw_signed = ""
    if isinstance(res, dict):
        data = res.get("data") if isinstance(res.get("data"), dict) else res
        raw_signed = str(data.get("signedURL") or data.get("signed_url") or "").strip()

    if raw_signed.startswith("/storage/v1/"):
        raw_signed = f"{supabase_url}{raw_signed}"
    elif raw_signed.startswith("/object/"):
        raw_signed = f"{supabase_url}/storage/v1{raw_signed}"

    if not raw_signed.startswith(("https://", "http://")):
        raise ValidationError(
            "Cloud storage returned an invalid signed photo URL.",
            status_code=502,
        )
    return raw_signed


def serialize_photo_for_owner(photo: PlantPhoto) -> dict:
    """Serialize a PlantPhoto for its authenticated owner, attaching a signed URL when remote."""
    if (photo.storage_provider or "local") == "supabase" and photo.storage_path:
        try:
            signed_url = create_signed_photo_url(photo)
        except ValidationError:
            signed_url = None
        return photo.to_dict(signed_url=signed_url)
    return photo.to_dict()


def get_signed_photo_url_for_owner(
    plant_id: int, photo_id: int, user_id: int, expires_in: int | None = None
) -> tuple[str, int]:
    """Verify plant and photo ownership and return (signed_or_local_url, ttl_seconds)."""
    plant = get_owned_personal_plant_or_404(plant_id, user_id)
    photo = PlantPhoto.query.filter_by(
        id=photo_id, plant_id=plant.id, user_id=user_id
    ).first()
    if photo is None:
        raise ValidationError("Photo not found.", status_code=404)

    ttl = int(
        expires_in
        if expires_in is not None
        else current_app.config.get("SUPABASE_SIGNED_URL_TTL_SECONDS", 3600)
    )
    ttl = max(60, min(ttl, 86400))

    if (photo.storage_provider or "local") == "supabase":
        return create_signed_photo_url(photo, expires_in=ttl), ttl
    return photo.resolved_url(), ttl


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
    provider = _get_photo_storage_provider()
    storage_bucket: str | None = None
    storage_path: str | None = None
    written_local_path: Path | None = None

    if provider == "supabase":
        storage_bucket, storage_path = _upload_to_supabase(
            raw_bytes,
            user_id=user_id,
            plant_id=plant.id,
            safe_filename=safe_filename,
            mime_type=expected_mime,
        )
    else:
        upload_dir = get_upload_dir()
        target_path = (upload_dir / safe_filename).resolve()
        if target_path.parent != upload_dir:
            raise ValidationError("Invalid upload path.")
        target_path.write_bytes(raw_bytes)
        written_local_path = target_path

    now = utcnow()
    photo = PlantPhoto(
        plant_id=plant.id,
        user_id=user_id,
        filename=safe_filename,
        storage_provider=provider,
        storage_bucket=storage_bucket,
        storage_path=storage_path,
        original_name=original_name,
        mime_type=expected_mime,
        file_size=len(raw_bytes),
        caption=clean_caption,
        plant_condition=clean_condition,
        analysis_type="none",
        taken_at=now,
    )

    try:
        db.session.add(photo)
        db.session.flush()

        resolved_url = photo.resolved_url()
        plant.photo_url = resolved_url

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
                    "url": resolved_url,
                    "caption": clean_caption,
                    "plant_condition": clean_condition,
                    "vision_analyzed": False,
                },
                source="user_reported",
                occurred_at=now,
            )
        )
        db.session.commit()
    except Exception:
        db.session.rollback()
        if provider == "supabase" and storage_path:
            _delete_from_supabase(storage_bucket, storage_path)
        if written_local_path is not None and written_local_path.exists():
            written_local_path.unlink(missing_ok=True)
        raise

    return photo, plant


def list_plant_photos(plant_id: int, user_id: int) -> list[PlantPhoto]:
    get_owned_personal_plant_or_404(plant_id, user_id)
    return (
        PlantPhoto.query.filter_by(plant_id=plant_id, user_id=user_id)
        .order_by(PlantPhoto.taken_at.desc(), PlantPhoto.id.desc())
        .all()
    )


def cleanup_photo_assets(photo_records: list[dict]) -> None:
    """Clean up local upload files or private cloud objects after DB deletion succeeds."""
    for entry in photo_records:
        provider = entry.get("storage_provider") or "local"
        if provider == "supabase":
            _delete_from_supabase(entry.get("storage_bucket"), entry.get("storage_path"))
        filename = entry.get("filename")
        if filename:
            upload_dir = get_upload_dir()
            file_path = (upload_dir / filename).resolve()
            if file_path.parent == upload_dir and file_path.exists():
                file_path.unlink(missing_ok=True)


def delete_plant_photo(plant_id: int, photo_id: int, user_id: int) -> int:
    plant = get_owned_personal_plant_or_404(plant_id, user_id)
    photo = PlantPhoto.query.filter_by(
        id=photo_id, plant_id=plant.id, user_id=user_id
    ).first()
    if photo is None:
        raise ValidationError("Photo not found.", status_code=404)

    deleted_url = photo.resolved_url()
    asset_snapshot = {
        "storage_provider": photo.storage_provider or "local",
        "storage_bucket": photo.storage_bucket,
        "storage_path": photo.storage_path,
        "filename": photo.filename,
    }

    db.session.delete(photo)
    db.session.flush()

    latest_remaining = (
        PlantPhoto.query.filter_by(plant_id=plant.id, user_id=user_id)
        .order_by(PlantPhoto.taken_at.desc(), PlantPhoto.id.desc())
        .first()
    )
    if plant.photo_url == deleted_url:
        plant.photo_url = latest_remaining.resolved_url() if latest_remaining else None

    db.session.commit()

    cleanup_photo_assets([asset_snapshot])
    return photo_id


def resolve_authorized_photo_target(
    filename: str, user_id: int | None
) -> tuple[Path | None, PlantPhoto, str | None]:
    """Verify safe filename and owner/demo authorization before serving or signing a photo."""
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

    if (photo.storage_provider or "local") == "supabase":
        signed_url = create_signed_photo_url(photo)
        return None, photo, signed_url

    upload_dir = get_upload_dir()
    file_path = (upload_dir / photo.filename).resolve()
    if file_path.parent != upload_dir or not file_path.is_file():
        raise ValidationError("Photo not found.", status_code=404)

    return upload_dir, photo, None


def resolve_authorized_photo_file(
    filename: str, user_id: int | None
) -> tuple[Path, PlantPhoto]:
    """Local-disk compatibility helper enforcing owner authorization before file serving."""
    upload_dir, photo, signed_url = resolve_authorized_photo_target(filename, user_id=user_id)
    if signed_url is not None or upload_dir is None:
        raise ValidationError("Photo not found.", status_code=404)
    return upload_dir, photo
