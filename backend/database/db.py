from flask_sqlalchemy import SQLAlchemy
from sqlalchemy import event, inspect, text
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


def _column_ddl(dialect: str) -> dict[str, str]:
    """Return dialect-compatible DDL fragments for SQLite and PostgreSQL."""
    if dialect == "postgresql":
        return {
            "bool_false": "BOOLEAN NOT NULL DEFAULT FALSE",
            "bool_true": "BOOLEAN NOT NULL DEFAULT TRUE",
            "datetime": "TIMESTAMP WITH TIME ZONE",
        }
    return {
        "bool_false": "BOOLEAN NOT NULL DEFAULT 0",
        "bool_true": "BOOLEAN NOT NULL DEFAULT 1",
        "datetime": "DATETIME",
    }


def _ensure_incremental_columns() -> None:
    """Safely add incremental columns and indexes on SQLite and PostgreSQL without deleting data."""
    dialect = db.engine.dialect.name
    if dialect not in {"sqlite", "postgresql"}:
        return

    ddl = _column_ddl(dialect)
    inspector = inspect(db.engine)
    existing_tables = set(inspector.get_table_names())

    migrations = {
        "plants": [
            ("user_id", "INTEGER REFERENCES users(id) ON DELETE CASCADE"),
            ("is_demo", ddl["bool_false"]),
            ("photo_url", "VARCHAR(500)"),
            ("environment", "VARCHAR(40) NOT NULL DEFAULT 'indoor'"),
            ("pot_or_area", "VARCHAR(120)"),
            ("soil_type", "VARCHAR(80)"),
            ("soil_condition", "VARCHAR(32) NOT NULL DEFAULT 'not_checked'"),
            ("sunlight_exposure", "VARCHAR(40) NOT NULL DEFAULT 'bright_indirect'"),
            ("temperature_known", ddl["bool_false"]),
            ("plant_condition", "VARCHAR(40) NOT NULL DEFAULT 'healthy'"),
            ("care_notes", "TEXT"),
            ("last_soil_check_at", ddl["datetime"]),
            ("updated_at", ddl["datetime"]),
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
            ("onboarding_completed", ddl["bool_false"]),
            ("temp_unit", "VARCHAR(8) NOT NULL DEFAULT 'C'"),
            ("reminders_enabled", ddl["bool_true"]),
            ("notifications_enabled", ddl["bool_true"]),
            ("reminder_frequency", "VARCHAR(24) NOT NULL DEFAULT 'daily'"),
            ("language", "VARCHAR(16) NOT NULL DEFAULT 'en'"),
            ("growing_region", "VARCHAR(120)"),
            ("space_type", "VARCHAR(40)"),
            ("sunlight_level", "VARCHAR(40)"),
            ("available_space", "VARCHAR(40)"),
            ("experience_level", "VARCHAR(40)"),
            ("preferred_categories", "TEXT NOT NULL DEFAULT '[]'"),
            ("care_time", "VARCHAR(40)"),
            ("updated_at", ddl["datetime"]),
        ],
        "plant_photos": [
            ("storage_provider", "VARCHAR(32) NOT NULL DEFAULT 'local'"),
            ("storage_bucket", "VARCHAR(120)"),
            ("storage_path", "VARCHAR(500)"),
        ],
    }

    existing_cols_by_table = {
        table_name: {col["name"] for col in inspector.get_columns(table_name)}
        for table_name in migrations
        if table_name in existing_tables
    }

    with db.engine.begin() as conn:
        added_is_demo_on_plants = False
        for table_name, columns in migrations.items():
            existing = existing_cols_by_table.get(table_name)
            if existing is None:
                continue
            for col_name, col_def in columns:
                if col_name not in existing:
                    conn.execute(
                        text(f"ALTER TABLE {table_name} ADD COLUMN {col_name} {col_def}")
                    )
                    if table_name == "plants" and col_name == "is_demo":
                        added_is_demo_on_plants = True

        if added_is_demo_on_plants:
            conn.execute(
                text("UPDATE plants SET is_demo = :is_demo_true WHERE user_id IS NULL"),
                {"is_demo_true": True},
            )

        index_statements = [
            ("plants", "CREATE INDEX IF NOT EXISTS ix_plants_user_id ON plants (user_id)"),
            ("plants", "CREATE INDEX IF NOT EXISTS ix_plants_is_demo ON plants (is_demo)"),
            ("sensor_readings", "CREATE INDEX IF NOT EXISTS ix_sensor_readings_source ON sensor_readings (source)"),
            ("sensor_readings", "CREATE INDEX IF NOT EXISTS ix_sensor_readings_simulation_id ON sensor_readings (simulation_id)"),
            ("users", "CREATE UNIQUE INDEX IF NOT EXISTS ix_users_email ON users (email)"),
            ("user_sessions", "CREATE UNIQUE INDEX IF NOT EXISTS ix_user_sessions_session_token_hash ON user_sessions (session_token_hash)"),
            ("user_sessions", "CREATE INDEX IF NOT EXISTS ix_user_sessions_user_id ON user_sessions (user_id)"),
            ("user_sessions", "CREATE INDEX IF NOT EXISTS ix_user_sessions_expires_at ON user_sessions (expires_at)"),
            ("user_sessions", "CREATE INDEX IF NOT EXISTS ix_user_sessions_revoked_at ON user_sessions (revoked_at)"),
            ("plant_photos", "CREATE UNIQUE INDEX IF NOT EXISTS ix_plant_photos_filename ON plant_photos (filename)"),
            ("plant_photos", "CREATE INDEX IF NOT EXISTS ix_plant_photos_plant_id ON plant_photos (plant_id)"),
            ("plant_photos", "CREATE INDEX IF NOT EXISTS ix_plant_photos_user_id ON plant_photos (user_id)"),
            ("plant_activities", "CREATE INDEX IF NOT EXISTS ix_plant_activities_plant_id ON plant_activities (plant_id)"),
            ("plant_activities", "CREATE INDEX IF NOT EXISTS ix_plant_activities_occurred_at ON plant_activities (occurred_at)"),
        ]
        for table_name, stmt in index_statements:
            if table_name in existing_tables:
                conn.execute(text(stmt))

        if "plants" in existing_tables:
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
                            temperature_known = :temp_known_true,
                            plant_condition = CASE WHEN plant_condition = 'healthy' THEN :plant_condition ELSE plant_condition END
                        WHERE is_demo = :is_demo_true AND user_id IS NULL AND name = :name
                        """
                    ),
                    {
                        "photo_url": p_url,
                        "environment": env,
                        "pot_or_area": pot,
                        "soil_type": soil_t,
                        "soil_condition": soil_c,
                        "sunlight_exposure": sun,
                        "temp_known_true": True,
                        "plant_condition": cond,
                        "is_demo_true": True,
                        "name": plant_name,
                    },
                )


def init_db(app) -> None:
    """Bind SQLAlchemy to the Flask app and create/migrate tables safely."""
    db.init_app(app)
    with app.app_context():
        import models  # noqa: F401  Ensure all SQLAlchemy models are registered

        db.create_all()
        _ensure_incremental_columns()
