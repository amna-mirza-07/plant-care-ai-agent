from flask import current_app, has_app_context, has_request_context
from sqlalchemy import and_, or_

from database.db import db
from models.plant import Plant
from services.auth_service import get_authenticated_context
from services.validation import ValidationError


def get_request_user_id() -> int | None:
    """Return the verified authenticated user_id for the current HTTP request, or None."""
    if not has_request_context():
        return None
    context = get_authenticated_context()
    if context is None:
        return None
    user, _session = context
    return user.id


def is_demo_read_only(user_id: int | None = None) -> bool:
    """Authenticated users can never mutate demo data; runtime defaults to read-only demo."""
    if user_id is not None:
        return True
    if has_app_context():
        return bool(current_app.config.get("DEMO_READ_ONLY", True))
    return True


def apply_plant_scope_filter(
    query,
    user_id: int | None,
    *,
    include_demo: bool = False,
):
    """Scope a SQLAlchemy query joined/rooted on Plant to the caller's allowed garden."""
    if user_id is not None:
        if include_demo:
            return query.filter(
                or_(
                    and_(Plant.user_id == user_id, Plant.is_demo.is_(False)),
                    Plant.is_demo.is_(True),
                )
            )
        return query.filter(Plant.user_id == user_id, Plant.is_demo.is_(False))

    if include_demo:
        return query.filter(Plant.user_id.is_(None))
    return query.filter(Plant.user_id.is_(None), Plant.is_demo.is_(True))


def get_plant_for_read_scope(
    plant_id: int,
    user_id: int | None,
    *,
    allow_demo: bool = False,
) -> Plant:
    """Fetch a plant only if readable by the caller; always return 404 on foreign plants."""
    plant = db.session.get(Plant, plant_id)
    if plant is None:
        raise ValidationError("Plant not found.", status_code=404)

    if user_id is not None:
        if plant.user_id == user_id and not plant.is_demo:
            return plant
        if allow_demo and plant.is_demo:
            return plant
        raise ValidationError("Plant not found.", status_code=404)

    if plant.user_id is None:
        return plant
    raise ValidationError("Plant not found.", status_code=404)


def get_owned_personal_plant_or_404(plant_id: int, user_id: int) -> Plant:
    """Fetch a personal plant strictly owned by user_id; return consistent 404 otherwise."""
    plant = Plant.query.filter_by(
        id=plant_id,
        user_id=user_id,
        is_demo=False,
    ).first()
    if plant is None:
        raise ValidationError("Plant not found.", status_code=404)
    return plant


def require_legacy_mutation_allowed(
    plant: Plant | None,
    user_id: int | None,
) -> Plant:
    """Enforce ownership and demo immutability on legacy mutating endpoints."""
    demo_locked = is_demo_read_only(user_id)

    if user_id is not None:
        if plant is None:
            raise ValidationError("Plant not found.", status_code=404)
        if plant.is_demo:
            raise ValidationError(
                "Demo plants are read-only and cannot be modified.",
                status_code=403,
            )
        if plant.user_id != user_id:
            raise ValidationError("Plant not found.", status_code=404)
        return plant

    # Unauthenticated caller
    if plant is None or plant.user_id is not None:
        if demo_locked:
            raise ValidationError("Authentication required.", status_code=401)
        raise ValidationError("Plant not found.", status_code=404)

    if plant.is_demo and demo_locked:
        raise ValidationError(
            "Demo plants are read-only and cannot be modified.",
            status_code=403,
        )
    if demo_locked:
        raise ValidationError("Authentication required.", status_code=401)
    return plant
