from models.alert import Alert
from models.care_action import CareAction
from models.plant import Plant


def get_dashboard_summary() -> dict:
    plants = Plant.query.order_by(Plant.id.asc()).all()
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
        Alert.query.filter_by(is_resolved=False)
        .order_by(Alert.created_at.desc(), Alert.id.desc())
        .all()
    )
    recent_care_activities = (
        CareAction.query.order_by(CareAction.created_at.desc(), CareAction.id.desc())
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
