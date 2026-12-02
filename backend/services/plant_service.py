from datetime import datetime, timedelta, timezone
from sqlalchemy import or_
from database.db import db
from models.alert import Alert
from models.care_action import CareAction
from models.plant import Plant
from models.plant_activity import PlantActivity
from models.sensor_reading import SensorReading
from models.user import User
from services.garden_scope import (
    apply_plant_scope_filter,
    get_owned_personal_plant_or_404,
    get_plant_for_read_scope,
    is_demo_read_only,
    require_legacy_mutation_allowed,
)
from services.monitoring_service import (
    PLANT_CONDITION_LABELS,
    SOIL_CONDITION_LABELS,
    SUNLIGHT_LABELS,
)
from services.photo_service import cleanup_photo_assets  # noqa: E402
from services.validation import (
    ValidationError,
    derive_plant_status,
    parse_float_in_range,
    parse_int_in_range,
    parse_iso_datetime,
    parse_non_empty_string,
    require_json_dict,
)

VALID_STATUSES = {"Healthy", "Needs Water", "Attention", "Critical"}
VALID_ENVIRONMENTS = {"indoor", "balcony", "rooftop", "outdoor", "farm"}
VALID_SOIL_CONDITIONS = {"wet", "slightly_moist", "dry", "not_checked"}
VALID_SUNLIGHT_EXPOSURES = {"low_shade", "partial_sun", "bright_indirect", "full_sun"}
VALID_PLANT_CONDITIONS = {
    "healthy",
    "drooping",
    "yellowing_leaves",
    "brown_tips",
    "pest_signs",
    "recovering",
    "new_growth",
}
VALID_ACTIVITY_TYPES = {
    "watering",
    "soil_check",
    "temperature_update",
    "sunlight_observation",
    "fertilizing",
    "pruning",
    "photo",
    "observation",
    "condition_update",
}
SOIL_CONDITION_MOISTURE_BASELINE = {
    "wet": 75.0,
    "slightly_moist": 55.0,
    "dry": 25.0,
    "not_checked": 50.0,
}


def _parse_optional_enum(value, field_name: str, allowed: set[str], default: str | None = None) -> str | None:
    if value is None or value == "":
        return default
    if not isinstance(value, str):
        raise ValidationError(f"Field '{field_name}' must be a string.")
    normalized = value.strip().lower()
    if normalized not in allowed:
        raise ValidationError(
            f"Field '{field_name}' must be one of: {', '.join(sorted(allowed))}."
        )
    return normalized


def _parse_optional_text(value, field_name: str, max_len: int) -> str | None:
    if value is None:
        return None
    if not isinstance(value, str):
        raise ValidationError(f"Field '{field_name}' must be a string.")
    cleaned = value.strip()
    if not cleaned:
        return None
    if len(cleaned) > max_len:
        raise ValidationError(f"Field '{field_name}' exceeds {max_len} characters.")
    return cleaned


def list_plants(
    status: str | None = None,
    search: str | None = None,
    user_id: int | None = None,
    personal_only: bool = False,
) -> list[Plant]:
    query = apply_plant_scope_filter(
        Plant.query,
        user_id=user_id,
        include_demo=not personal_only and user_id is None,
    )
    if status and status.strip() and status.strip().lower() != "all":
        query = query.filter(Plant.status == status.strip())
    if search and search.strip():
        term = f"%{search.strip()}%"
        query = query.filter(
            or_(
                Plant.name.ilike(term),
                Plant.scientific_name.ilike(term),
                Plant.location.ilike(term),
                Plant.plant_type.ilike(term),
            )
        )
    return query.order_by(Plant.id.asc()).all()


def get_plant_or_404(
    plant_id: int,
    user_id: int | None = None,
    allow_demo: bool = False,
) -> Plant:
    return get_plant_for_read_scope(plant_id, user_id=user_id, allow_demo=allow_demo)


def create_plant(
    payload: dict,
    user_id: int | None = None,
    is_demo: bool = False,
    enforce_auth_on_demo_readonly: bool = False,
) -> Plant:
    if user_id is None and enforce_auth_on_demo_readonly and is_demo_read_only(None):
        raise ValidationError("Authentication required.", status_code=401)
    data = require_json_dict(payload)
    name = parse_non_empty_string(data.get("name"), "name", 120)
    location = parse_non_empty_string(data.get("location"), "location", 120)

    environment = _parse_optional_enum(
        data.get("environment"), "environment", VALID_ENVIRONMENTS, default="indoor"
    )
    pot_or_area = _parse_optional_text(data.get("pot_or_area"), "pot_or_area", 120)
    soil_type = _parse_optional_text(data.get("soil_type"), "soil_type", 80)
    soil_condition = _parse_optional_enum(
        data.get("soil_condition"),
        "soil_condition",
        VALID_SOIL_CONDITIONS,
        default="not_checked",
    )
    sunlight_exposure = _parse_optional_enum(
        data.get("sunlight_exposure"),
        "sunlight_exposure",
        VALID_SUNLIGHT_EXPOSURES,
        default="bright_indirect",
    )
    plant_condition = _parse_optional_enum(
        data.get("plant_condition"),
        "plant_condition",
        VALID_PLANT_CONDITIONS,
        default="healthy",
    )
    care_notes = _parse_optional_text(data.get("care_notes"), "care_notes", 1000)

    if "moisture" in data:
        moisture = parse_float_in_range(data.get("moisture"), "moisture", 0.0, 100.0)
    elif user_id is not None or "soil_condition" in data:
        moisture = SOIL_CONDITION_MOISTURE_BASELINE[soil_condition]
    else:
        moisture = parse_float_in_range(data.get("moisture"), "moisture", 0.0, 100.0)

    target_min = parse_float_in_range(
        data.get("target_moisture_min", 40.0),
        "target_moisture_min",
        0.0,
        100.0,
    )
    target_max = parse_float_in_range(
        data.get("target_moisture_max", 70.0),
        "target_moisture_max",
        0.0,
        100.0,
    )
    if target_min > target_max:
        raise ValidationError(
            "Field 'target_moisture_min' cannot exceed 'target_moisture_max'."
        )

    raw_temp = data.get("temperature")
    if "temperature" in data and raw_temp is None:
        temperature = 22.0
        temperature_known = False
    elif "temperature" in data:
        temperature = parse_float_in_range(raw_temp, "temperature", -20.0, 60.0)
        temperature_known = True
    else:
        temperature = 22.0
        temperature_known = user_id is None

    sunlight_hours_map = {
        "low_shade": 2.5,
        "partial_sun": 4.5,
        "bright_indirect": 6.0,
        "full_sun": 8.0,
    }
    light_hours = parse_float_in_range(
        data.get("light_hours", sunlight_hours_map[sunlight_exposure]),
        "light_hours",
        0.0,
        24.0,
    )
    health_score = parse_int_in_range(
        data.get("health_score", 90 if moisture >= target_min else 75),
        "health_score",
        0,
        100,
    )
    watering_frequency = parse_int_in_range(
        data.get("watering_frequency", 5), "watering_frequency", 1, 90
    )

    scientific_name = data.get("scientific_name")
    if scientific_name is not None:
        scientific_name = str(scientific_name).strip()[:150] or None

    plant_type = str(data.get("plant_type") or "Tropical").strip()[:80]
    status = data.get("status")
    if status is not None:
        status = parse_non_empty_string(status, "status", 40)
        if status not in VALID_STATUSES:
            raise ValidationError(
                f"Invalid status '{status}'. Must be one of: {', '.join(sorted(VALID_STATUSES))}."
            )
    else:
        status = derive_plant_status(moisture, target_min, target_max)

    last_watered = parse_iso_datetime(data.get("last_watered"), "last_watered")
    now = datetime.now(timezone.utc)
    last_soil_check_at = now if soil_condition != "not_checked" else None

    plant = Plant(
        user_id=user_id,
        is_demo=bool(is_demo) if user_id is None else False,
        name=name,
        scientific_name=scientific_name,
        plant_type=plant_type,
        location=location,
        moisture=moisture,
        target_moisture_min=target_min,
        target_moisture_max=target_max,
        temperature=temperature,
        light_hours=light_hours,
        health_score=health_score,
        status=status,
        watering_frequency=watering_frequency,
        last_watered=last_watered,
        environment=environment,
        pot_or_area=pot_or_area,
        soil_type=soil_type,
        soil_condition=soil_condition,
        sunlight_exposure=sunlight_exposure,
        temperature_known=temperature_known,
        plant_condition=plant_condition,
        care_notes=care_notes,
        last_soil_check_at=last_soil_check_at,
    )
    db.session.add(plant)
    db.session.flush()

    db.session.add(
        SensorReading(
            plant_id=plant.id,
            moisture=plant.moisture,
            temperature=plant.temperature,
            light_level=plant.light_hours,
        )
    )
    if user_id is not None:
        db.session.add(
            PlantActivity(
                plant_id=plant.id,
                user_id=user_id,
                activity_type="observation",
                summary=f"Added {plant.name} to garden ({SOIL_CONDITION_LABELS[soil_condition]}).",
                details_json={
                    "environment": environment,
                    "pot_or_area": pot_or_area,
                    "soil_type": soil_type,
                    "soil_condition": soil_condition,
                    "sunlight_exposure": sunlight_exposure,
                    "plant_condition": plant_condition,
                    "temperature_known": temperature_known,
                    "temperature": temperature if temperature_known else None,
                },
                source="user_reported",
                occurred_at=now,
            )
        )
    db.session.commit()
    return plant


def update_plant(
    plant_id: int,
    payload: dict,
    user_id: int | None = None,
    personal_only: bool = False,
) -> Plant:
    if personal_only:
        if user_id is None:
            raise ValidationError("Authentication required.", status_code=401)
        plant = get_owned_personal_plant_or_404(plant_id, user_id)
    else:
        plant = require_legacy_mutation_allowed(
            db.session.get(Plant, plant_id), user_id
        )
    data = require_json_dict(payload)

    if "name" in data:
        plant.name = parse_non_empty_string(data["name"], "name", 120)
    if "scientific_name" in data:
        val = data["scientific_name"]
        plant.scientific_name = str(val).strip()[:150] if val is not None else None
    if "plant_type" in data:
        plant.plant_type = parse_non_empty_string(data["plant_type"], "plant_type", 80)
    if "location" in data:
        plant.location = parse_non_empty_string(data["location"], "location", 120)
    if "moisture" in data:
        plant.moisture = parse_float_in_range(data["moisture"], "moisture", 0.0, 100.0)

    new_min = (
        parse_float_in_range(
            data["target_moisture_min"], "target_moisture_min", 0.0, 100.0
        )
        if "target_moisture_min" in data
        else plant.target_moisture_min
    )
    new_max = (
        parse_float_in_range(
            data["target_moisture_max"], "target_moisture_max", 0.0, 100.0
        )
        if "target_moisture_max" in data
        else plant.target_moisture_max
    )
    if new_min > new_max:
        raise ValidationError(
            "Field 'target_moisture_min' cannot exceed 'target_moisture_max'."
        )
    plant.target_moisture_min = new_min
    plant.target_moisture_max = new_max

    if "temperature" in data:
        if data["temperature"] is None:
            plant.temperature_known = False
        else:
            plant.temperature = parse_float_in_range(
                data["temperature"], "temperature", -20.0, 60.0
            )
            plant.temperature_known = True
    if "light_hours" in data:
        plant.light_hours = parse_float_in_range(
            data["light_hours"], "light_hours", 0.0, 24.0
        )
    if "health_score" in data:
        plant.health_score = parse_int_in_range(
            data["health_score"], "health_score", 0, 100
        )
    if "watering_frequency" in data:
        plant.watering_frequency = parse_int_in_range(
            data["watering_frequency"], "watering_frequency", 1, 90
        )
    if "last_watered" in data:
        plant.last_watered = parse_iso_datetime(data["last_watered"], "last_watered")
    if "environment" in data:
        plant.environment = _parse_optional_enum(
            data["environment"], "environment", VALID_ENVIRONMENTS, default="indoor"
        )
    if "pot_or_area" in data:
        plant.pot_or_area = _parse_optional_text(data["pot_or_area"], "pot_or_area", 120)
    if "soil_type" in data:
        plant.soil_type = _parse_optional_text(data["soil_type"], "soil_type", 80)
    if "soil_condition" in data:
        plant.soil_condition = _parse_optional_enum(
            data["soil_condition"],
            "soil_condition",
            VALID_SOIL_CONDITIONS,
            default="not_checked",
        )
        if plant.soil_condition != "not_checked":
            plant.last_soil_check_at = datetime.now(timezone.utc)
    if "sunlight_exposure" in data:
        plant.sunlight_exposure = _parse_optional_enum(
            data["sunlight_exposure"],
            "sunlight_exposure",
            VALID_SUNLIGHT_EXPOSURES,
            default="bright_indirect",
        )
    if "plant_condition" in data:
        plant.plant_condition = _parse_optional_enum(
            data["plant_condition"],
            "plant_condition",
            VALID_PLANT_CONDITIONS,
            default="healthy",
        )
    if "care_notes" in data:
        plant.care_notes = _parse_optional_text(data["care_notes"], "care_notes", 1000)

    if "status" in data:
        status = parse_non_empty_string(data["status"], "status", 40)
        if status not in VALID_STATUSES:
            raise ValidationError(
                f"Invalid status '{status}'. Must be one of: {', '.join(sorted(VALID_STATUSES))}."
            )
        plant.status = status
    elif any(
        key in data
        for key in ("moisture", "target_moisture_min", "target_moisture_max")
    ):
        plant.status = derive_plant_status(
            plant.moisture, plant.target_moisture_min, plant.target_moisture_max
        )

    db.session.commit()
    return plant


def delete_plant(
    plant_id: int,
    user_id: int | None = None,
    personal_only: bool = False,
) -> int:
    if personal_only:
        if user_id is None:
            raise ValidationError("Authentication required.", status_code=401)
        plant = get_owned_personal_plant_or_404(plant_id, user_id)
    else:
        plant = require_legacy_mutation_allowed(
            db.session.get(Plant, plant_id), user_id
        )
    deleted_id = plant.id
    photo_snapshots = [
        {
            "storage_provider": p.storage_provider or "local",
            "storage_bucket": p.storage_bucket,
            "storage_path": p.storage_path,
            "filename": p.filename,
        }
        for p in plant.photos
    ]
    db.session.delete(plant)
    db.session.commit()
    if photo_snapshots:
        cleanup_photo_assets(photo_snapshots)
    return deleted_id


def list_sensor_readings(
    plant_id: int,
    limit: int = 50,
    user_id: int | None = None,
) -> list[SensorReading]:
    get_plant_for_read_scope(plant_id, user_id=user_id, allow_demo=True)
    return (
        SensorReading.query.filter_by(plant_id=plant_id)
        .order_by(SensorReading.recorded_at.desc(), SensorReading.id.desc())
        .limit(limit)
        .all()
    )


def create_sensor_reading(
    plant_id: int,
    payload: dict,
    user_id: int | None = None,
) -> tuple[SensorReading, Plant]:
    plant = require_legacy_mutation_allowed(
        db.session.get(Plant, plant_id), user_id
    )
    data = require_json_dict(payload)

    moisture = parse_float_in_range(data.get("moisture"), "moisture", 0.0, 100.0)
    temperature = parse_float_in_range(
        data.get("temperature", plant.temperature), "temperature", -20.0, 60.0
    )
    light_level = parse_float_in_range(
        data.get("light_level", plant.light_hours), "light_level", 0.0, 100000.0
    )

    reading = SensorReading(
        plant_id=plant.id,
        moisture=moisture,
        temperature=temperature,
        light_level=light_level,
    )
    db.session.add(reading)

    plant.moisture = moisture
    plant.temperature = temperature
    if light_level <= 24.0:
        plant.light_hours = light_level
    plant.status = derive_plant_status(
        moisture, plant.target_moisture_min, plant.target_moisture_max
    )

    if moisture < plant.target_moisture_min:
        existing_open = Alert.query.filter_by(
            plant_id=plant.id, alert_type="low_moisture", is_resolved=False
        ).first()
        if existing_open is None:
            severity = "high" if moisture < plant.target_moisture_min - 8 else "medium"
            db.session.add(
                Alert(
                    plant_id=plant.id,
                    alert_type="low_moisture",
                    message=(
                        f"{plant.name} moisture dropped to {moisture}% "
                        f"(target {plant.target_moisture_min}–{plant.target_moisture_max}%)."
                    ),
                    severity=severity,
                )
            )

    db.session.commit()
    return reading, plant


def list_alerts(
    resolved: bool | None = None,
    plant_id: int | None = None,
    user_id: int | None = None,
) -> list[Alert]:
    query = apply_plant_scope_filter(
        Alert.query.join(Plant),
        user_id=user_id,
        include_demo=(user_id is None),
    )
    if resolved is not None:
        query = query.filter(Alert.is_resolved == resolved)
    if plant_id is not None:
        get_plant_for_read_scope(
            plant_id, user_id=user_id, allow_demo=(user_id is None)
        )
        query = query.filter(Alert.plant_id == plant_id)
    return query.order_by(Alert.is_resolved.asc(), Alert.created_at.desc(), Alert.id.desc()).all()


def resolve_alert(alert_id: int, user_id: int | None = None) -> Alert:
    alert = db.session.get(Alert, alert_id)
    if alert is None:
        if user_id is None and is_demo_read_only(None):
            raise ValidationError("Authentication required.", status_code=401)
        raise ValidationError(f"Alert with id {alert_id} not found.", status_code=404)
    require_legacy_mutation_allowed(alert.plant, user_id)
    alert.is_resolved = True
    db.session.commit()
    return alert


def list_care_actions(
    plant_id: int | None = None,
    limit: int = 50,
    user_id: int | None = None,
) -> list[CareAction]:
    query = apply_plant_scope_filter(
        CareAction.query.join(Plant),
        user_id=user_id,
        include_demo=(user_id is None),
    )
    if plant_id is not None:
        get_plant_for_read_scope(
            plant_id, user_id=user_id, allow_demo=(user_id is None)
        )
        query = query.filter(CareAction.plant_id == plant_id)
    return query.order_by(CareAction.created_at.desc(), CareAction.id.desc()).limit(limit).all()


def create_care_action(
    payload: dict,
    user_id: int | None = None,
) -> tuple[CareAction, Plant]:
    data = require_json_dict(payload)
    plant_id = parse_int_in_range(data.get("plant_id"), "plant_id", minimum=1)
    plant = require_legacy_mutation_allowed(
        db.session.get(Plant, plant_id), user_id
    )

    action_type = parse_non_empty_string(data.get("action_type"), "action_type", 64)
    description = parse_non_empty_string(data.get("description"), "description", 500)

    moisture_before = parse_float_in_range(
        data.get("moisture_before", plant.moisture),
        "moisture_before",
        0.0,
        100.0,
        allow_none=True,
    )
    moisture_after = parse_float_in_range(
        data.get("moisture_after"),
        "moisture_after",
        0.0,
        100.0,
        allow_none=True,
    )

    if action_type.lower() == "water":
        if moisture_after is None:
            moisture_after = round(
                min(
                    plant.target_moisture_max - 2.0,
                    max(plant.moisture + 20.0, plant.target_moisture_min + 10.0),
                ),
                2,
            )
        plant.moisture = moisture_after
        plant.last_watered = datetime.now(timezone.utc)
        plant.status = derive_plant_status(
            plant.moisture, plant.target_moisture_min, plant.target_moisture_max
        )
        if plant.moisture >= plant.target_moisture_min:
            open_alerts = Alert.query.filter_by(
                plant_id=plant.id, alert_type="low_moisture", is_resolved=False
            ).all()
            for alert in open_alerts:
                alert.is_resolved = True

    action = CareAction(
        plant_id=plant.id,
        action_type=action_type,
        description=description,
        moisture_before=moisture_before,
        moisture_after=moisture_after,
    )
    db.session.add(action)
    db.session.commit()
    return action, plant


def _as_utc(dt: datetime) -> datetime:
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


def complete_garden_onboarding(user: User, payload: dict) -> tuple[str, list[Plant]]:
    """Complete first-time onboarding as an empty garden or independent starter copies."""
    data = require_json_dict(payload)
    unexpected = sorted(set(data.keys()) - {"choice"})
    if unexpected:
        raise ValidationError(
            f"Unexpected fields in onboarding request: {', '.join(unexpected)}."
        )

    raw_choice = data.get("choice")
    if not isinstance(raw_choice, str) or not raw_choice.strip():
        raise ValidationError("Field 'choice' must be 'empty' or 'starter'.")
    choice = raw_choice.strip().lower()
    if choice not in {"empty", "starter"}:
        raise ValidationError("Field 'choice' must be 'empty' or 'starter'.")

    if user.onboarding_completed:
        raise ValidationError(
            "Garden onboarding has already been completed.", status_code=409
        )

    if choice == "empty":
        user.onboarding_completed = True
        db.session.commit()
        return "empty", []

    demo_plants = (
        Plant.query.filter_by(is_demo=True, user_id=None)
        .order_by(Plant.id.asc())
        .all()
    )
    cloned_plants: list[Plant] = []
    for demo in demo_plants:
        cloned = Plant(
            user_id=user.id,
            is_demo=False,
            name=demo.name,
            scientific_name=demo.scientific_name,
            plant_type=demo.plant_type,
            location=demo.location,
            moisture=demo.moisture,
            target_moisture_min=demo.target_moisture_min,
            target_moisture_max=demo.target_moisture_max,
            temperature=demo.temperature,
            light_hours=demo.light_hours,
            health_score=demo.health_score,
            status=demo.status,
            watering_frequency=demo.watering_frequency,
            last_watered=demo.last_watered,
            photo_url=demo.photo_url,
            environment=demo.environment,
            pot_or_area=demo.pot_or_area,
            soil_type=demo.soil_type,
            soil_condition=demo.soil_condition,
            sunlight_exposure=demo.sunlight_exposure,
            temperature_known=demo.temperature_known,
            plant_condition=demo.plant_condition,
            care_notes=demo.care_notes,
            last_soil_check_at=demo.last_soil_check_at,
        )
        db.session.add(cloned)
        db.session.flush()
        db.session.add(
            SensorReading(
                plant_id=cloned.id,
                moisture=cloned.moisture,
                temperature=cloned.temperature,
                light_level=cloned.light_hours,
                source="real",
            )
        )
        if cloned.moisture < cloned.target_moisture_min:
            severity = (
                "high" if cloned.moisture < cloned.target_moisture_min - 8 else "medium"
            )
            db.session.add(
                Alert(
                    plant_id=cloned.id,
                    alert_type="low_moisture",
                    message=(
                        f"{cloned.name} moisture dropped to {cloned.moisture}% "
                        f"(target {cloned.target_moisture_min}–{cloned.target_moisture_max}%)."
                    ),
                    severity=severity,
                    is_resolved=False,
                )
            )
        cloned_plants.append(cloned)

    user.onboarding_completed = True
    db.session.commit()
    return "starter", cloned_plants


def water_personal_plant(
    plant_id: int,
    user_id: int,
    payload: dict | None = None,
) -> tuple[CareAction, Plant]:
    """Record a manual watering event on a personal plant with duplicate/range checks."""
    plant = get_owned_personal_plant_or_404(plant_id, user_id)
    data = require_json_dict(payload) if payload is not None else {}

    allowed = {
        "amount_ml",
        "moisture_after",
        "note",
        "description",
        "watered_at",
        "soil_condition_before",
    }
    unexpected = sorted(set(data.keys()) - allowed)
    if unexpected:
        raise ValidationError(
            f"Unexpected fields in watering request: {', '.join(unexpected)}."
        )

    amount_ml = parse_float_in_range(
        data.get("amount_ml"), "amount_ml", 1.0, 10000.0, allow_none=True
    )
    moisture_after = parse_float_in_range(
        data.get("moisture_after"), "moisture_after", 0.0, 100.0, allow_none=True
    )
    if moisture_after is not None and moisture_after < plant.moisture:
        raise ValidationError(
            "Field 'moisture_after' cannot be lower than current soil moisture when watering."
        )

    soil_condition_before = _parse_optional_enum(
        data.get("soil_condition_before"),
        "soil_condition_before",
        VALID_SOIL_CONDITIONS,
        default=plant.soil_condition or "not_checked",
    )

    watered_at = parse_iso_datetime(data.get("watered_at"), "watered_at")
    now = datetime.now(timezone.utc)
    if watered_at is not None and _as_utc(watered_at) > now + timedelta(minutes=5):
        raise ValidationError("Field 'watered_at' cannot be in the future.")
    recorded_time = _as_utc(watered_at) if watered_at is not None else now

    raw_note = data.get("note") if "note" in data else data.get("description")
    note = None
    if raw_note is not None:
        note = parse_non_empty_string(raw_note, "note", max_len=300)

    cooldown = timedelta(minutes=10)
    if (now - recorded_time) < cooldown:
        if plant.last_watered is not None and (now - _as_utc(plant.last_watered)) < cooldown:
            raise ValidationError(
                "This plant was watered recently. Please wait before watering again.",
                status_code=409,
            )

        recent_water_action = (
            CareAction.query.filter_by(plant_id=plant.id, action_type="water")
            .order_by(CareAction.created_at.desc(), CareAction.id.desc())
            .first()
        )
        if (
            recent_water_action is not None
            and recent_water_action.created_at is not None
            and (now - _as_utc(recent_water_action.created_at)) < cooldown
        ):
            raise ValidationError(
                "This plant was watered recently. Please wait before watering again.",
                status_code=409,
            )

    if plant.moisture >= 95.0:
        raise ValidationError(
            "This plant's soil is already saturated and does not need watering."
        )

    moisture_before = plant.moisture
    if moisture_after is None:
        moisture_after = round(
            max(
                moisture_before,
                min(
                    100.0,
                    max(moisture_before + 15.0, plant.target_moisture_min + 10.0),
                    max(moisture_before, plant.target_moisture_max - 2.0),
                ),
            ),
            2,
        )

    plant.moisture = moisture_after
    if plant.last_watered is None or recorded_time >= _as_utc(plant.last_watered):
        plant.last_watered = recorded_time
        plant.soil_condition = "wet"
        plant.last_soil_check_at = recorded_time
    plant.status = derive_plant_status(
        plant.moisture, plant.target_moisture_min, plant.target_moisture_max
    )

    if plant.moisture >= plant.target_moisture_min:
        open_alerts = Alert.query.filter_by(
            plant_id=plant.id, alert_type="low_moisture", is_resolved=False
        ).all()
        for alert in open_alerts:
            alert.is_resolved = True

    if note is not None:
        description = note
    elif amount_ml is not None:
        description = f"Watered {plant.name} ({int(round(amount_ml))} ml)."
    else:
        description = f"Watered {plant.name}."

    action = CareAction(
        plant_id=plant.id,
        action_type="water",
        description=description,
        moisture_before=moisture_before,
        moisture_after=moisture_after,
        source="user_reported",
        created_at=recorded_time,
    )
    db.session.add(action)
    db.session.add(
        PlantActivity(
            plant_id=plant.id,
            user_id=user_id,
            activity_type="watering",
            summary=description,
            details_json={
                "amount_ml": amount_ml,
                "soil_condition_before": soil_condition_before,
                "soil_condition_label_before": SOIL_CONDITION_LABELS.get(
                    soil_condition_before
                ),
                "note": note,
            },
            source="user_reported",
            occurred_at=recorded_time,
        )
    )
    db.session.add(
        SensorReading(
            plant_id=plant.id,
            moisture=moisture_after,
            temperature=plant.temperature,
            light_level=plant.light_hours,
            source="real",
            recorded_at=recorded_time,
        )
    )
    db.session.commit()
    return action, plant


def record_plant_check_in(
    plant_id: int,
    user_id: int,
    payload: dict,
) -> tuple[PlantActivity, Plant]:
    """Record a manual soil check, plant condition update, or care observation."""
    plant = get_owned_personal_plant_or_404(plant_id, user_id)
    data = require_json_dict(payload)
    allowed = {
        "activity_type",
        "soil_condition",
        "plant_condition",
        "temperature",
        "sunlight_exposure",
        "note",
        "occurred_at",
    }
    unexpected = sorted(set(data.keys()) - allowed)
    if unexpected:
        raise ValidationError(
            f"Unexpected fields in plant update: {', '.join(unexpected)}."
        )
    if not data:
        raise ValidationError("Please provide at least one update or observation.")

    now = datetime.now(timezone.utc)
    occurred_at = parse_iso_datetime(data.get("occurred_at"), "occurred_at") or now
    if _as_utc(occurred_at) > now + timedelta(minutes=5):
        raise ValidationError("Field 'occurred_at' cannot be in the future.")

    activity_type = _parse_optional_enum(
        data.get("activity_type"),
        "activity_type",
        VALID_ACTIVITY_TYPES - {"watering", "photo"},
        default="soil_check",
    )

    details: dict = {}
    summary_parts: list[str] = []

    if "soil_condition" in data and data["soil_condition"] is not None:
        soil_cond = _parse_optional_enum(
            data["soil_condition"], "soil_condition", VALID_SOIL_CONDITIONS
        )
        plant.soil_condition = soil_cond
        if soil_cond != "not_checked":
            plant.last_soil_check_at = _as_utc(occurred_at)
            plant.moisture = SOIL_CONDITION_MOISTURE_BASELINE[soil_cond]
            plant.status = derive_plant_status(
                plant.moisture, plant.target_moisture_min, plant.target_moisture_max
            )
        details["soil_condition"] = soil_cond
        summary_parts.append(SOIL_CONDITION_LABELS[soil_cond])

    if "plant_condition" in data and data["plant_condition"] is not None:
        cond = _parse_optional_enum(
            data["plant_condition"], "plant_condition", VALID_PLANT_CONDITIONS
        )
        plant.plant_condition = cond
        details["plant_condition"] = cond
        summary_parts.append(f"Condition: {PLANT_CONDITION_LABELS[cond]}")

    if "temperature" in data:
        if data["temperature"] is None:
            plant.temperature_known = False
            details["temperature_known"] = False
            summary_parts.append("Temperature cleared")
        else:
            temp = parse_float_in_range(
                data["temperature"], "temperature", -20.0, 60.0
            )
            plant.temperature = temp
            plant.temperature_known = True
            details["temperature_known"] = True
            details["temperature"] = temp
            summary_parts.append(f"Temperature: {temp}°C")

    if "sunlight_exposure" in data and data["sunlight_exposure"] is not None:
        sun = _parse_optional_enum(
            data["sunlight_exposure"], "sunlight_exposure", VALID_SUNLIGHT_EXPOSURES
        )
        plant.sunlight_exposure = sun
        details["sunlight_exposure"] = sun
        summary_parts.append(f"Sunlight: {SUNLIGHT_LABELS[sun]}")

    note = _parse_optional_text(data.get("note"), "note", 500)
    if note:
        details["note"] = note
        summary_parts.append(note)

    if not summary_parts:
        summary_parts.append(activity_type.replace("_", " ").capitalize())

    activity = PlantActivity(
        plant_id=plant.id,
        user_id=user_id,
        activity_type=activity_type,
        summary=" • ".join(summary_parts)[:500],
        details_json=details,
        source="user_reported",
        occurred_at=_as_utc(occurred_at),
    )
    db.session.add(activity)
    if activity_type in {"fertilizing", "pruning"}:
        db.session.add(
            CareAction(
                plant_id=plant.id,
                action_type=activity_type,
                description=activity.summary,
                moisture_before=plant.moisture,
                moisture_after=plant.moisture,
                source="user_reported",
                created_at=_as_utc(occurred_at),
            )
        )
    db.session.commit()
    return activity, plant


def list_plant_activities(
    plant_id: int,
    user_id: int,
    limit: int = 50,
) -> list[PlantActivity]:
    get_owned_personal_plant_or_404(plant_id, user_id)
    return (
        PlantActivity.query.filter_by(plant_id=plant_id, user_id=user_id)
        .order_by(PlantActivity.occurred_at.desc(), PlantActivity.id.desc())
        .limit(limit)
        .all()
    )
