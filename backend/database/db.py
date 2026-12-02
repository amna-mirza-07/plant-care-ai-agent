from flask_sqlalchemy import SQLAlchemy
from sqlalchemy import event, text
from sqlalchemy.engine import Engine

db = SQLAlchemy()


@event.listens_for(Engine, "connect")
def _enable_sqlite_foreign_keys(dbapi_connection, _connection_record):
    """Ensure SQLite enforces foreign key constraints and ON DELETE CASCADE."""
    module_name = type(dbapi_connection).__module__
    if "sqlite3" in module_name:
        cursor = dbapi_connection.cursor()
        cursor.execute("PRAGMA foreign_keys=ON")
        cursor.close()


def _ensure_sqlite_columns() -> None:
    """Safely add incremental columns and indexes to existing SQLite tables without deleting data."""
    if db.engine.dialect.name != "sqlite":
        return

    migrations = {
        "plants": [
            ("user_id", "INTEGER REFERENCES users(id) ON DELETE CASCADE"),
            ("is_demo", "BOOLEAN NOT NULL DEFAULT 0"),
            ("photo_url", "VARCHAR(500)"),
            ("environment", "VARCHAR(40) NOT NULL DEFAULT 'indoor'"),
            ("pot_or_area", "VARCHAR(120)"),
            ("soil_type", "VARCHAR(80)"),
            ("soil_condition", "VARCHAR(32) NOT NULL DEFAULT 'not_checked'"),
            ("sunlight_exposure", "VARCHAR(40) NOT NULL DEFAULT 'bright_indirect'"),
            ("temperature_known", "BOOLEAN NOT NULL DEFAULT 0"),
            ("plant_condition", "VARCHAR(40) NOT NULL DEFAULT 'healthy'"),
            ("care_notes", "TEXT"),
            ("last_soil_check_at", "DATETIME"),
            ("updated_at", "DATETIME"),
        ],
        "sensor_readings": [
            ("source", "VARCHAR(32) NOT NULL DEFAULT 'real'"),
            ("simulation_id", "VARCHAR(64)"),
            ("hour_step", "INTEGER"),
        ],
        "care_actions": [
            ("source", "VARCHAR(32) NOT NULL DEFAULT 'manual'"),
        ],
        "users": [
            ("onboarding_completed", "BOOLEAN NOT NULL DEFAULT 0"),
            ("temp_unit", "VARCHAR(8) NOT NULL DEFAULT 'C'"),
            ("reminders_enabled", "BOOLEAN NOT NULL DEFAULT 1"),
            ("notifications_enabled", "BOOLEAN NOT NULL DEFAULT 1"),
            ("reminder_frequency", "VARCHAR(24) NOT NULL DEFAULT 'daily'"),
            ("language", "VARCHAR(16) NOT NULL DEFAULT 'en'"),
            ("growing_region", "VARCHAR(120)"),
            ("space_type", "VARCHAR(40)"),
            ("sunlight_level", "VARCHAR(40)"),
            ("available_space", "VARCHAR(40)"),
            ("experience_level", "VARCHAR(40)"),
            ("preferred_categories", "TEXT NOT NULL DEFAULT '[]'"),
            ("care_time", "VARCHAR(40)"),
            ("updated_at", "DATETIME"),
        ],
    }

    with db.engine.begin() as conn:
        added_is_demo_on_plants = False
        for table_name, columns in migrations.items():
            table_rows = conn.execute(text(f"PRAGMA table_info({table_name})")).fetchall()
            if not table_rows:
                continue
            existing = {row[1] for row in table_rows}
            for col_name, col_def in columns:
                if col_name not in existing:
                    conn.execute(
                        text(f"ALTER TABLE {table_name} ADD COLUMN {col_name} {col_def}")
                    )
                    if table_name == "plants" and col_name == "is_demo":
                        added_is_demo_on_plants = True

        if added_is_demo_on_plants:
            conn.execute(
                text("UPDATE plants SET is_demo = 1 WHERE user_id IS NULL")
            )

        index_statements = [
            "CREATE INDEX IF NOT EXISTS ix_plants_user_id ON plants (user_id)",
            "CREATE INDEX IF NOT EXISTS ix_plants_is_demo ON plants (is_demo)",
            "CREATE INDEX IF NOT EXISTS ix_sensor_readings_source ON sensor_readings (source)",
            "CREATE INDEX IF NOT EXISTS ix_sensor_readings_simulation_id ON sensor_readings (simulation_id)",
            "CREATE UNIQUE INDEX IF NOT EXISTS ix_users_email ON users (email)",
            "CREATE UNIQUE INDEX IF NOT EXISTS ix_user_sessions_session_token_hash ON user_sessions (session_token_hash)",
            "CREATE INDEX IF NOT EXISTS ix_user_sessions_user_id ON user_sessions (user_id)",
            "CREATE INDEX IF NOT EXISTS ix_user_sessions_expires_at ON user_sessions (expires_at)",
            "CREATE INDEX IF NOT EXISTS ix_user_sessions_revoked_at ON user_sessions (revoked_at)",
            "CREATE UNIQUE INDEX IF NOT EXISTS ix_plant_photos_filename ON plant_photos (filename)",
            "CREATE INDEX IF NOT EXISTS ix_plant_photos_plant_id ON plant_photos (plant_id)",
            "CREATE INDEX IF NOT EXISTS ix_plant_photos_user_id ON plant_photos (user_id)",
            "CREATE INDEX IF NOT EXISTS ix_plant_activities_plant_id ON plant_activities (plant_id)",
            "CREATE INDEX IF NOT EXISTS ix_plant_activities_occurred_at ON plant_activities (occurred_at)",
        ]
        for stmt in index_statements:
            conn.execute(text(stmt))

        demo_photo_map = {
            "Monstera Deliciosa": (
                "/images/plants/monstera.jpg",
                "indoor",
                "10-inch ceramic pot",
                "Chunky aroid potting mix",
                "slightly_moist",
                "bright_indirect",
                "healthy",
            ),
            "Fiddle Leaf Fig": (
                "/images/plants/fiddle-leaf-fig.jpg",
                "indoor",
                "12-inch planter pot",
                "Well-draining indoor potting mix",
                "dry",
                "bright_indirect",
                "drooping",
            ),
            "Calathea Orbifolia": (
                "/images/plants/calathea.jpg",
                "indoor",
                "8-inch nursery pot",
                "Moisture-retentive coco coir mix",
                "slightly_moist",
                "partial_sun",
                "healthy",
            ),
            "Snake Plant": (
                "/images/plants/snake-plant.jpg",
                "indoor",
                "8-inch minimalist ceramic pot",
                "Sandy succulent & cactus mix",
                "dry",
                "partial_sun",
                "healthy",
            ),
            "Peace Lily": (
                "/images/plants/peace-lily.jpg",
                "indoor",
                "9-inch ceramic pot",
                "Loamy indoor potting soil",
                "slightly_moist",
                "partial_sun",
                "healthy",
            ),
            "Golden Pothos": (
                "/images/plants/golden-pothos.jpg",
                "indoor",
                "7-inch hanging ceramic pot",
                "Standard indoor potting mix",
                "slightly_moist",
                "bright_indirect",
                "new_growth",
            ),
        }
        for plant_name, (
            p_url,
            env,
            pot,
            soil_t,
            soil_c,
            sun,
            cond,
        ) in demo_photo_map.items():
            conn.execute(
                text(
                    """
                    UPDATE plants
                    SET photo_url = COALESCE(photo_url, :photo_url),
                        environment = :environment,
                        pot_or_area = COALESCE(pot_or_area, :pot_or_area),
                        soil_type = COALESCE(soil_type, :soil_type),
                        soil_condition = CASE WHEN soil_condition = 'not_checked' THEN :soil_condition ELSE soil_condition END,
                        sunlight_exposure = :sunlight_exposure,
                        temperature_known = 1,
                        plant_condition = CASE WHEN plant_condition = 'healthy' THEN :plant_condition ELSE plant_condition END
                    WHERE is_demo = 1 AND user_id IS NULL AND name = :name
                    """
                ),
                {
                    "photo_url": p_url,
                    "environment": env,
                    "pot_or_area": pot,
                    "soil_type": soil_t,
                    "soil_condition": soil_c,
                    "sunlight_exposure": sun,
                    "plant_condition": cond,
                    "name": plant_name,
                },
            )


def init_db(app) -> None:
    """Bind SQLAlchemy to the Flask app and create/migrate tables safely."""
    db.init_app(app)
    with app.app_context():
        import models  # noqa: F401  Ensure all SQLAlchemy models are registered

        db.create_all()
        _ensure_sqlite_columns()
