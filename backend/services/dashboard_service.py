from models.alert import Alert
from models.care_action import CareAction
from models.plant import Plant
from services.garden_scope import apply_plant_scope_filter


def get_dashboard_summary(
    user_id: int | None = None,
    demo_only: bool = False,
) -> dict:
    include_demo = user_id is None and not demo_only
    plants = (
        apply_plant_scope_filter(
            Plant.query,
            user_id=user_id,
            include_demo=include_demo,
        )
        .order_by(Plant.id.asc())
        .all()
    )
    total_plants = len(plants)
    healthy_plants = sum(1 for p in plants if p.status == "Healthy")
    plants_needing_water = sum(1 for p in plants if p.status == "Needs Water")
    plants_needing_attention = sum(
        1 for p in plants if p.status in ("Attention", "Critical")
    )
    average_moisture = (
        round(sum(p.moisture for p in plants) / total_plants, 2)
        if total_plants
        else 0.0
    )

    active_alerts = (
        apply_plant_scope_filter(
            Alert.query.join(Plant).filter(Alert.is_resolved.is_(False)),
            user_id=user_id,
            include_demo=include_demo,
        )
        .order_by(Alert.created_at.desc(), Alert.id.desc())
        .all()
    )
    recent_care_activities = (
        apply_plant_scope_filter(
            CareAction.query.join(Plant),
            user_id=user_id,
            include_demo=include_demo,
        )
        .order_by(CareAction.created_at.desc(), CareAction.id.desc())
        .limit(10)
        .all()
    )

    plant_summaries = [
        {
            "id": p.id,
            "name": p.name,
            "scientific_name": p.scientific_name,
            "plant_type": p.plant_type,
            "location": p.location,
            "moisture": p.moisture,
            "target_moisture_min": p.target_moisture_min,
            "target_moisture_max": p.target_moisture_max,
            "temperature": p.temperature,
            "light_hours": p.light_hours,
            "health_score": p.health_score,
            "status": p.status,
            "last_watered": p.last_watered.isoformat() if p.last_watered else None,
        }
        for p in plants
    ]

    return {
        "total_plants": total_plants,
        "healthy_plants": healthy_plants,
        "plants_needing_water": plants_needing_water,
        "plants_needing_attention": plants_needing_attention,
        "average_moisture": average_moisture,
        "active_alerts": [a.to_dict() for a in active_alerts],
        "active_alerts_count": len(active_alerts),
        "recent_care_activities": [c.to_dict() for c in recent_care_activities],
        "plant_summaries": plant_summaries,
    }
