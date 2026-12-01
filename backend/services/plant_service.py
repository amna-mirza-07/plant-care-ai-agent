from datetime import datetime, timezone
from sqlalchemy import or_
from database.db import db
from models.alert import Alert
from models.care_action import CareAction
from models.plant import Plant
from models.sensor_reading import SensorReading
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


def list_plants(status: str | None = None, search: str | None = None) -> list[Plant]:
    query = Plant.query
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


def get_plant_or_404(plant_id: int) -> Plant:
    plant = db.session.get(Plant, plant_id)
    if plant is None:
        raise ValidationError(f"Plant with id {plant_id} not found.", status_code=404)
    return plant


def create_plant(payload: dict) -> Plant:
    data = require_json_dict(payload)
    name = parse_non_empty_string(data.get("name"), "name", 120)
    location = parse_non_empty_string(data.get("location"), "location", 120)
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

    temperature = parse_float_in_range(
        data.get("temperature", 22.0), "temperature", -20.0, 60.0
    )
    light_hours = parse_float_in_range(
        data.get("light_hours", 5.0), "light_hours", 0.0, 24.0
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

    plant = Plant(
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
    db.session.commit()
    return plant


def update_plant(plant_id: int, payload: dict) -> Plant:
    plant = get_plant_or_404(plant_id)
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
        plant.temperature = parse_float_in_range(
            data["temperature"], "temperature", -20.0, 60.0
        )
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


def delete_plant(plant_id: int) -> int:
    plant = get_plant_or_404(plant_id)
    deleted_id = plant.id
    db.session.delete(plant)
    db.session.commit()
    return deleted_id


def list_sensor_readings(plant_id: int, limit: int = 50) -> list[SensorReading]:
    get_plant_or_404(plant_id)
    return (
        SensorReading.query.filter_by(plant_id=plant_id)
        .order_by(SensorReading.recorded_at.desc(), SensorReading.id.desc())
        .limit(limit)
        .all()
    )


def create_sensor_reading(plant_id: int, payload: dict) -> tuple[SensorReading, Plant]:
    plant = get_plant_or_404(plant_id)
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
    resolved: bool | None = None, plant_id: int | None = None
) -> list[Alert]:
    query = Alert.query
    if resolved is not None:
        query = query.filter(Alert.is_resolved == resolved)
    if plant_id is not None:
        query = query.filter(Alert.plant_id == plant_id)
    return query.order_by(Alert.is_resolved.asc(), Alert.created_at.desc(), Alert.id.desc()).all()


def resolve_alert(alert_id: int) -> Alert:
    alert = db.session.get(Alert, alert_id)
    if alert is None:
        raise ValidationError(f"Alert with id {alert_id} not found.", status_code=404)
    alert.is_resolved = True
    db.session.commit()
    return alert


def list_care_actions(plant_id: int | None = None, limit: int = 50) -> list[CareAction]:
    query = CareAction.query
    if plant_id is not None:
        get_plant_or_404(plant_id)
        query = query.filter(CareAction.plant_id == plant_id)
    return query.order_by(CareAction.created_at.desc(), CareAction.id.desc()).limit(limit).all()


def create_care_action(payload: dict) -> tuple[CareAction, Plant]:
    data = require_json_dict(payload)
    plant_id = parse_int_in_range(data.get("plant_id"), "plant_id", minimum=1)
    plant = get_plant_or_404(plant_id)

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
