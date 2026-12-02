from datetime import datetime, timedelta, timezone
from database.db import db
from models.alert import Alert
from models.care_action import CareAction
from models.plant import Plant
from models.sensor_reading import SensorReading


def seed_demo_data() -> bool:
    """Seed six demo plants and initial readings only when shared demo plants do not exist.

    Returns True if seed data was inserted, False if demo plants already existed.
    """
    if Plant.query.filter_by(is_demo=True).first() is not None:
        return False

    now = datetime.now(timezone.utc)

    demo_plants = [
        {
            "plant": Plant(
                user_id=None,
                is_demo=True,
                name="Monstera Deliciosa",
                scientific_name="Monstera deliciosa",
                plant_type="Tropical Aroid",
                location="Living Room • East Window",
                moisture=68.0,
                target_moisture_min=55.0,
                target_moisture_max=75.0,
                temperature=22.8,
                light_hours=6.5,
                health_score=94,
                status="Healthy",
                watering_frequency=5,
                last_watered=now - timedelta(days=2),
                photo_url="/images/plants/monstera.jpg",
                environment="indoor",
                pot_or_area="10-inch ceramic pot",
                soil_type="Chunky aroid potting mix",
                soil_condition="slightly_moist",
                sunlight_exposure="bright_indirect",
                temperature_known=True,
                plant_condition="healthy",
                last_soil_check_at=now - timedelta(days=1),
            ),
            "history": [
                (48, 54.0, 22.4, 6.0),
                (36, 74.0, 22.7, 6.2),
                (18, 70.5, 23.0, 6.5),
                (0, 68.0, 22.8, 6.5),
            ],
        },
        {
            "plant": Plant(
                user_id=None,
                is_demo=True,
                name="Fiddle Leaf Fig",
                scientific_name="Ficus lyrata",
                plant_type="Indoor Tree",
                location="Sunroom • South Corner",
                moisture=34.0,
                target_moisture_min=45.0,
                target_moisture_max=65.0,
                temperature=24.1,
                light_hours=7.5,
                health_score=76,
                status="Needs Water",
                watering_frequency=6,
                last_watered=now - timedelta(days=6),
                photo_url="/images/plants/fiddle-leaf-fig.jpg",
                environment="indoor",
                pot_or_area="12-inch planter pot",
                soil_type="Well-draining indoor potting mix",
                soil_condition="dry",
                sunlight_exposure="bright_indirect",
                temperature_known=True,
                plant_condition="drooping",
                last_soil_check_at=now - timedelta(hours=12),
            ),
            "history": [
                (48, 47.0, 23.8, 7.2),
                (24, 39.5, 24.3, 7.6),
                (0, 34.0, 24.1, 7.5),
            ],
        },
        {
            "plant": Plant(
                user_id=None,
                is_demo=True,
                name="Calathea Orbifolia",
                scientific_name="Goeppertia orbifolia",
                plant_type="Prayer Plant",
                location="Bedroom • North Shelf",
                moisture=48.0,
                target_moisture_min=55.0,
                target_moisture_max=75.0,
                temperature=21.6,
                light_hours=4.5,
                health_score=71,
                status="Attention",
                watering_frequency=4,
                last_watered=now - timedelta(days=4),
                photo_url="/images/plants/calathea.jpg",
                environment="indoor",
                pot_or_area="8-inch nursery pot",
                soil_type="Moisture-retentive coco coir mix",
                soil_condition="slightly_moist",
                sunlight_exposure="partial_sun",
                temperature_known=True,
                plant_condition="healthy",
                last_soil_check_at=now - timedelta(days=1),
            ),
            "history": [
                (48, 58.0, 21.5, 4.4),
                (24, 52.0, 21.7, 4.6),
                (0, 48.0, 21.6, 4.5),
            ],
        },
        {
            "plant": Plant(
                user_id=None,
                is_demo=True,
                name="Snake Plant",
                scientific_name="Dracaena trifasciata",
                plant_type="Succulent",
                location="Home Office • Desk Side",
                moisture=29.0,
                target_moisture_min=20.0,
                target_moisture_max=40.0,
                temperature=22.3,
                light_hours=5.0,
                health_score=98,
                status="Healthy",
                watering_frequency=18,
                last_watered=now - timedelta(days=11),
                photo_url="/images/plants/snake-plant.jpg",
                environment="indoor",
                pot_or_area="8-inch minimalist ceramic pot",
                soil_type="Sandy succulent & cactus mix",
                soil_condition="dry",
                sunlight_exposure="partial_sun",
                temperature_known=True,
                plant_condition="healthy",
                last_soil_check_at=now - timedelta(days=3),
            ),
            "history": [
                (48, 32.0, 22.1, 5.0),
                (24, 30.5, 22.3, 5.0),
                (0, 29.0, 22.3, 5.0),
            ],
        },
        {
            "plant": Plant(
                user_id=None,
                is_demo=True,
                name="Peace Lily",
                scientific_name="Spathiphyllum wallisii",
                plant_type="Flowering Foliage",
                location="Living Room • Console",
                moisture=64.0,
                target_moisture_min=50.0,
                target_moisture_max=72.0,
                temperature=22.5,
                light_hours=4.8,
                health_score=91,
                status="Healthy",
                watering_frequency=5,
                last_watered=now - timedelta(days=3),
                photo_url="/images/plants/peace-lily.jpg",
                environment="indoor",
                pot_or_area="9-inch ceramic pot",
                soil_type="Loamy indoor potting soil",
                soil_condition="slightly_moist",
                sunlight_exposure="partial_sun",
                temperature_known=True,
                plant_condition="healthy",
                last_soil_check_at=now - timedelta(days=1),
            ),
            "history": [
                (48, 68.0, 22.4, 4.7),
                (24, 66.0, 22.6, 4.8),
                (0, 64.0, 22.5, 4.8),
            ],
        },
        {
            "plant": Plant(
                user_id=None,
                is_demo=True,
                name="Golden Pothos",
                scientific_name="Epipremnum aureum",
                plant_type="Trailing Vine",
                location="Kitchen • Hanging Shelf",
                moisture=57.0,
                target_moisture_min=40.0,
                target_moisture_max=65.0,
                temperature=23.0,
                light_hours=5.5,
                health_score=95,
                status="Healthy",
                watering_frequency=7,
                last_watered=now - timedelta(days=4),
                photo_url="/images/plants/golden-pothos.jpg",
                environment="indoor",
                pot_or_area="7-inch hanging ceramic pot",
                soil_type="Standard indoor potting mix",
                soil_condition="slightly_moist",
                sunlight_exposure="bright_indirect",
                temperature_known=True,
                plant_condition="new_growth",
                last_soil_check_at=now - timedelta(days=2),
            ),
            "history": [
                (48, 62.0, 22.9, 5.4),
                (24, 59.5, 23.1, 5.5),
                (0, 57.0, 23.0, 5.5),
            ],
        },
    ]

    plant_by_name = {}
    for entry in demo_plants:
        plant = entry["plant"]
        db.session.add(plant)
        db.session.flush()
        plant_by_name[plant.name] = plant

        for hours_ago, moisture, temp, light in entry["history"]:
            db.session.add(
                SensorReading(
                    plant_id=plant.id,
                    moisture=moisture,
                    temperature=temp,
                    light_level=light,
                    recorded_at=now - timedelta(hours=hours_ago),
                )
            )

    fiddle = plant_by_name["Fiddle Leaf Fig"]
    calathea = plant_by_name["Calathea Orbifolia"]
    monstera = plant_by_name["Monstera Deliciosa"]
    peace_lily = plant_by_name["Peace Lily"]

    db.session.add_all(
        [
            Alert(
                plant_id=fiddle.id,
                alert_type="low_moisture",
                message="Fiddle Leaf Fig moisture dropped to 34.0% (target 45.0–65.0%).",
                severity="high",
                is_resolved=False,
                created_at=now - timedelta(minutes=25),
            ),
            Alert(
                plant_id=calathea.id,
                alert_type="low_moisture",
                message="Calathea Orbifolia moisture is 48.0% — misting and watering check advised.",
                severity="medium",
                is_resolved=False,
                created_at=now - timedelta(hours=2),
            ),
            CareAction(
                plant_id=monstera.id,
                action_type="water",
                description="Watered Monstera Deliciosa (400 ml) after morning check.",
                moisture_before=54.0,
                moisture_after=74.0,
                created_at=now - timedelta(days=2),
            ),
            CareAction(
                plant_id=peace_lily.id,
                action_type="mist",
                description="Misted Peace Lily foliage to maintain balanced humidity.",
                moisture_before=64.0,
                moisture_after=64.0,
                created_at=now - timedelta(days=1),
            ),
        ]
    )

    db.session.commit()
    return True
