from datetime import datetime, timedelta, timezone
from typing import Any

from models.plant import Plant
from models.plant_activity import PlantActivity
from models.plant_photo import PlantPhoto

SOIL_CONDITION_LABELS = {
    "wet": "Soil is wet",
    "slightly_moist": "Soil is slightly moist",
    "dry": "Soil is dry",
    "not_checked": "I have not checked",
}

PLANT_CONDITION_LABELS = {
    "healthy": "Looking healthy",
    "drooping": "Leaves drooping",
    "yellowing_leaves": "Yellowing leaves",
    "brown_tips": "Brown leaf tips",
    "pest_signs": "Possible pest signs",
    "recovering": "Recovering",
    "new_growth": "Showing new growth",
}

SUNLIGHT_LABELS = {
    "low_shade": "Mostly shade / low light",
    "partial_sun": "Part sun & part shade",
    "bright_indirect": "Bright indirect light",
    "full_sun": "Full direct sun",
}


def _as_utc(dt: datetime) -> datetime:
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


def format_elapsed_duration(hours: float | None) -> str:
    if hours is None:
        return "Not recorded yet"
    total_mins = max(0, int(round(hours * 60)))
    if total_mins < 60:
        return f"{total_mins} min{'s' if total_mins != 1 else ''} ago"
    total_hours = total_mins // 60
    if total_hours < 24:
        return f"{total_hours} hr{'s' if total_hours != 1 else ''} ago"
    days = total_hours // 24
    rem_hours = total_hours % 24
    if rem_hours == 0:
        return f"{days} day{'s' if days != 1 else ''} ago"
    return f"{days} day{'s' if days != 1 else ''}, {rem_hours} hr{'s' if rem_hours != 1 else ''} ago"


def compute_plant_monitoring(plant: Plant, now: datetime | None = None) -> dict[str, Any]:
    """Compute time-based soil-check estimates without fabricating moisture absorption."""
    current = _as_utc(now or datetime.now(timezone.utc))

    hours_since_watered: float | None = None
    days_since_watered: float | None = None
    if plant.last_watered is not None:
        delta = current - _as_utc(plant.last_watered)
        hours_since_watered = round(max(0.0, delta.total_seconds() / 3600.0), 1)
        days_since_watered = round(hours_since_watered / 24.0, 2)

    hours_since_soil_check: float | None = None
    if plant.last_soil_check_at is not None:
        delta_check = current - _as_utc(plant.last_soil_check_at)
        hours_since_soil_check = round(max(0.0, delta_check.total_seconds() / 3600.0), 1)

    base_days = float(plant.watering_frequency or 5)
    multiplier = 1.0

    soil_text = (plant.soil_type or "").lower()
    if any(k in soil_text for k in ("sand", "cactus", "succulent", "perlite", "bark")):
        multiplier *= 0.85
    elif any(k in soil_text for k in ("clay", "peat", "loam", "moisture")):
        multiplier *= 1.15

    pot_text = (plant.pot_or_area or "").lower()
    if any(k in pot_text for k in ("terracotta", "small", "hanging")):
        multiplier *= 0.85
    elif any(k in pot_text for k in ("bed", "plot", "field", "large", "ground")):
        multiplier *= 1.15

    env = (plant.environment or "indoor").lower()
    if env in {"rooftop", "outdoor", "farm"}:
        multiplier *= 0.85
    elif env == "balcony":
        multiplier *= 0.92

    soil_cond = plant.soil_condition or "not_checked"
    if soil_cond == "wet":
        check_factor = 0.75
    elif soil_cond == "slightly_moist":
        check_factor = 0.4
    else:
        check_factor = 0.0

    estimated_check_hours = round(max(12.0, base_days * 24.0 * multiplier * 0.65), 1)

    reference_time = plant.last_soil_check_at or plant.last_watered
    next_check_at: datetime | None = None
    if soil_cond in {"dry", "not_checked"}:
        check_status = "check_now"
        next_check_at = current
        reminder_message = (
            "Check whether watering is needed — your last update says the soil is dry."
            if soil_cond == "dry"
            else "Check the soil by touch and log whether it feels wet, slightly moist, or dry."
        )
    elif reference_time is None:
        check_status = "check_now"
        next_check_at = current
        reminder_message = (
            "No watering or soil check has been logged yet. Check the soil before watering."
        )
    else:
        ref_utc = _as_utc(reference_time)
        interval_hours = max(12.0, base_days * 24.0 * multiplier * check_factor)
        next_check_at = ref_utc + timedelta(hours=interval_hours)
        hours_until_due = (next_check_at - current).total_seconds() / 3600.0
        if hours_until_due < -12.0:
            check_status = "check_overdue"
            reminder_message = (
                "Soil check is overdue — check whether watering is needed rather than watering automatically."
            )
        elif hours_until_due <= 18.0:
            check_status = "due_soon"
            reminder_message = (
                "Check the soil soon to see whether watering is needed."
            )
        else:
            check_status = "on_track"
            reminder_message = (
                "Soil was checked or watered recently. Check again near the suggested time before watering."
            )

    return {
        "plant_id": plant.id,
        "hours_since_last_watered": hours_since_watered,
        "days_since_last_watered": days_since_watered,
        "elapsed_watering_label": format_elapsed_duration(hours_since_watered),
        "hours_since_last_soil_check": hours_since_soil_check,
        "elapsed_soil_check_label": format_elapsed_duration(hours_since_soil_check),
        "reported_soil_condition": soil_cond,
        "reported_soil_label": SOIL_CONDITION_LABELS.get(soil_cond, "Not checked"),
        "estimated_check_interval_hours": estimated_check_hours,
        "next_check_at": next_check_at.isoformat() if next_check_at else None,
        "check_status": check_status,
        "reminder_message": reminder_message,
        "moisture_is_measured": False,
    }


def generate_plant_recommendations(plant: Plant) -> dict[str, Any]:
    """Generate grounded recommendations clearly separated by evidence provenance."""
    monitoring = compute_plant_monitoring(plant)

    user_reported: list[dict[str, str]] = [
        {
            "provenance": "user_reported",
            "label": "User-reported",
            "text": f"Soil update: {monitoring['reported_soil_label']}.",
        },
        {
            "provenance": "user_reported",
            "label": "User-reported",
            "text": (
                f"Last watered: {monitoring['elapsed_watering_label']}."
                if plant.last_watered
                else "Last watered: not recorded yet."
            ),
        },
        {
            "provenance": "user_reported",
            "label": "User-reported",
            "text": f"Plant condition: {PLANT_CONDITION_LABELS.get(plant.plant_condition, plant.plant_condition)}.",
        },
        {
            "provenance": "user_reported",
            "label": "User-reported",
            "text": (
                f"Environment: {plant.environment} ({plant.location})"
                + (f" • {plant.pot_or_area}" if plant.pot_or_area else "")
                + (f" • {plant.soil_type}" if plant.soil_type else "")
                + "."
            ),
        },
    ]

    if plant.temperature_known:
        user_reported.append(
            {
                "provenance": "user_reported",
                "label": "User-reported",
                "text": f"Reported temperature: {plant.temperature}°C.",
            }
        )
    else:
        user_reported.append(
            {
                "provenance": "user_reported",
                "label": "User-reported",
                "text": "Temperature was not entered by you, so room temperature is treated as unknown.",
            }
        )

    latest_obs = (
        PlantActivity.query.filter_by(plant_id=plant.id)
        .filter(PlantActivity.activity_type.in_(["observation", "soil_check", "fertilizing", "pruning"]))
        .order_by(PlantActivity.occurred_at.desc(), PlantActivity.id.desc())
        .first()
    )
    if latest_obs:
        user_reported.append(
            {
                "provenance": "user_reported",
                "label": "User-reported",
                "text": f"Latest note: {latest_obs.summary}",
            }
        )

    ai_estimates: list[dict[str, str]] = [
        {
            "provenance": "ai_estimate",
            "label": "Estimate (not a measurement)",
            "text": monitoring["reminder_message"],
        },
        {
            "provenance": "ai_estimate",
            "label": "Estimate (not a measurement)",
            "text": (
                f"Estimated soil-check rhythm for your {plant.environment} setup is roughly every "
                f"{round(monitoring['estimated_check_interval_hours'] / 24.0, 1)} days — "
                "always feel the top 2–3 cm of soil before watering."
            ),
        },
    ]

    general_guidance: list[dict[str, str]] = [
        {
            "provenance": "general_guidance",
            "label": "General plant-care guidance",
            "text": (
                f"Light guidance ({SUNLIGHT_LABELS.get(plant.sunlight_exposure, plant.sunlight_exposure)}): "
                f"watch leaf orientation and adjust distance from harsh afternoon glare if leaf tips crisp."
            ),
        },
        {
            "provenance": "general_guidance",
            "label": "General plant-care guidance",
            "text": (
                "Water thoroughly only when the soil feels dry enough for this variety, and let excess water drain freely."
            ),
        },
    ]

    if plant.plant_condition == "yellowing_leaves":
        general_guidance.append(
            {
                "provenance": "general_guidance",
                "label": "General plant-care guidance",
                "text": "Yellowing leaves often follow soggy soil or low light — check drainage before adding more water.",
            }
        )
    elif plant.plant_condition == "drooping":
        general_guidance.append(
            {
                "provenance": "general_guidance",
                "label": "General plant-care guidance",
                "text": "Drooping can happen from either dry soil or waterlogged roots — check the soil first.",
            }
        )

    vision_photos = (
        PlantPhoto.query.filter_by(plant_id=plant.id, analysis_type="vision")
        .order_by(PlantPhoto.taken_at.desc())
        .all()
    )
    visual_observations: list[dict[str, str]] = []
    vision_analyzed = len(vision_photos) > 0
    if not vision_analyzed:
        visual_status_note = (
            "No vision AI model has inspected your plant photos. Uploaded photos are saved safely in your visual history."
        )
    else:
        visual_status_note = "Visual observations came from a vision-capable analysis."

    return {
        "monitoring": monitoring,
        "recommendations": {
            "user_reported": user_reported,
            "ai_estimates": ai_estimates,
            "general_guidance": general_guidance,
            "visual_observations": visual_observations,
            "vision_analyzed": vision_analyzed,
            "visual_status_note": visual_status_note,
        },
    }
