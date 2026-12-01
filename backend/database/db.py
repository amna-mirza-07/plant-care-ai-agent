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
    """Safely add Sprint 3 columns to existing SQLite tables without deleting data."""
    if db.engine.dialect.name != "sqlite":
        return

    migrations = {
        "sensor_readings": [
            ("source", "VARCHAR(32) NOT NULL DEFAULT 'real'"),
            ("simulation_id", "VARCHAR(64)"),
            ("hour_step", "INTEGER"),
        ],
        "care_actions": [
            ("source", "VARCHAR(32) NOT NULL DEFAULT 'manual'"),
        ],
    }

    with db.engine.begin() as conn:
        for table_name, columns in migrations.items():
            existing = {
                row[1]
                for row in conn.execute(text(f"PRAGMA table_info({table_name})")).fetchall()
            }
            for col_name, col_def in columns:
                if col_name not in existing:
                    conn.execute(
                        text(f"ALTER TABLE {table_name} ADD COLUMN {col_name} {col_def}")
                    )

        conn.execute(
            text(
                "CREATE INDEX IF NOT EXISTS ix_sensor_readings_source ON sensor_readings (source)"
            )
        )
        conn.execute(
            text(
                "CREATE INDEX IF NOT EXISTS ix_sensor_readings_simulation_id ON sensor_readings (simulation_id)"
            )
        )


def init_db(app) -> None:
    """Bind SQLAlchemy to the Flask app and create/migrate tables safely."""
    db.init_app(app)
    with app.app_context():
        import models  # noqa: F401  Ensure all SQLAlchemy models are registered

        db.create_all()
        _ensure_sqlite_columns()
