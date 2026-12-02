import io
import sqlite3
import sys
import tempfile
import unittest
from datetime import datetime, timedelta, timezone
from pathlib import Path

BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app import create_app  # noqa: E402
from database import db  # noqa: E402
from models import CareAction, Plant, PlantActivity, PlantPhoto  # noqa: E402

# Minimal valid 1x1 PNG bytes
VALID_PNG_BYTES = (
    b"\x89PNG\r\n\x1a\n"
    b"\x00\x00\x00\rIHDR\x00\x00\x00\x01\x00\x00\x00\x01\x08\x02\x00\x00\x00\x90wS\xde"
    b"\x00\x00\x00\x0cIDATx\x9cc`\x00\x00\x00\x02\x00\x01H\xaf\xa4q"
    b"\x00\x00\x00\x00IEND\xaeB`\x82"
)


class TestRealisticManualMonitoring(unittest.TestCase):
    def setUp(self):
        self.tmp_dir = tempfile.TemporaryDirectory()
        self.db_path = Path(self.tmp_dir.name) / "test_manual_monitoring.db"
        self.upload_dir = Path(self.tmp_dir.name) / "uploads"
        self.upload_dir.mkdir(parents=True, exist_ok=True)
        self.db_uri = f"sqlite:///{self.db_path.as_posix()}"
        self.app = create_app(
            test_config={
                "TESTING": True,
                "DEMO_READ_ONLY": True,
                "SQLALCHEMY_DATABASE_URI": self.db_uri,
                "SECRET_KEY": "manual-monitoring-secret",
                "UPLOAD_FOLDER": str(self.upload_dir),
            },
            seed_on_init=True,
        )

    def tearDown(self):
        with self.app.app_context():
            db.session.remove()
            db.engine.dispose()
        self.tmp_dir.cleanup()

    def _register_user(self, name: str, email: str, password: str = "GardenPass123"):
        client = self.app.test_client()
        res = client.post(
            "/api/auth/register",
            json={"name": name, "email": email, "password": password},
        )
        self.assertEqual(res.status_code, 201)
        data = res.get_json()
        return client, data["user"], data["csrf_token"]

    def test_01_demo_garden_has_real_photos_and_time_based_monitoring(self):
        res = self.app.test_client().get("/api/garden/demo")
        self.assertEqual(res.status_code, 200)
        data = res.get_json()
        self.assertTrue(data["is_demo"])
        self.assertEqual(data["count"], 6)
        self.assertIn("monitoring_by_plant", data)

        for plant in data["plants"]:
            self.assertTrue(plant["photo_url"].startswith("/images/plants/"))
            self.assertIn(str(plant["id"]), data["monitoring_by_plant"])
            mon = data["monitoring_by_plant"][str(plant["id"])]
            self.assertFalse(mon["moisture_is_measured"])

    def test_02_create_and_edit_plant_with_optional_temperature(self):
        client, _user, csrf = self._register_user("Manual User", "manual@example.com")

        res = client.post(
            "/api/garden/plants",
            headers={"X-CSRF-Token": csrf},
            json={
                "name": "Rooftop Basil",
                "scientific_name": "Ocimum basilicum",
                "plant_type": "Herb",
                "environment": "rooftop",
                "location": "East Parapet",
                "pot_or_area": "Terracotta 25 cm pot",
                "soil_type": "Well-draining compost",
                "soil_condition": "slightly_moist",
                "sunlight_exposure": "full_sun",
                "temperature": None,
                "plant_condition": "new_growth",
                "watering_frequency": 3,
                "care_notes": "Pinch flowers back weekly.",
            },
        )
        self.assertEqual(res.status_code, 201)
        plant = res.get_json()["plant"]
        self.assertEqual(plant["environment"], "rooftop")
        self.assertEqual(plant["pot_or_area"], "Terracotta 25 cm pot")
        self.assertEqual(plant["soil_condition"], "slightly_moist")
        self.assertEqual(plant["sunlight_exposure"], "full_sun")
        self.assertFalse(plant["temperature_known"])
        self.assertEqual(plant["plant_condition"], "new_growth")

        # Edit to provide known temperature, then clear again
        edit_res = client.patch(
            f"/api/garden/plants/{plant['id']}",
            headers={"X-CSRF-Token": csrf},
            json={"temperature": 27.5, "soil_condition": "dry"},
        )
        self.assertEqual(edit_res.status_code, 200)
        edited = edit_res.get_json()["plant"]
        self.assertTrue(edited["temperature_known"])
        self.assertEqual(edited["temperature"], 27.5)
        self.assertEqual(edited["soil_condition"], "dry")

        clear_res = client.patch(
            f"/api/garden/plants/{plant['id']}",
            headers={"X-CSRF-Token": csrf},
            json={"temperature": None},
        )
        self.assertEqual(clear_res.status_code, 200)
        self.assertFalse(clear_res.get_json()["plant"]["temperature_known"])

    def test_03_watering_records_and_check_ins_build_activity_history(self):
        client, _user, csrf = self._register_user("History User", "history@example.com")
        created = client.post(
            "/api/garden/plants",
            headers={"X-CSRF-Token": csrf},
            json={
                "name": "Balcony Fern",
                "environment": "balcony",
                "location": "Shaded corner",
                "soil_condition": "dry",
                "temperature": None,
            },
        ).get_json()["plant"]
        pid = created["id"]

        past_time = (datetime.now(timezone.utc) - timedelta(days=2)).isoformat()
        water_res = client.post(
            f"/api/garden/plants/{pid}/water",
            headers={"X-CSRF-Token": csrf},
            json={
                "watered_at": past_time,
                "amount_ml": 250,
                "soil_condition_before": "dry",
                "note": "Watered slowly at the base.",
            },
        )
        self.assertEqual(water_res.status_code, 200)
        self.assertEqual(water_res.get_json()["care_action"]["source"], "user_reported")

        # Record soil check + fertilizing check-in
        soil_res = client.post(
            f"/api/garden/plants/{pid}/check-in",
            headers={"X-CSRF-Token": csrf},
            json={
                "activity_type": "soil_check",
                "soil_condition": "slightly_moist",
                "plant_condition": "healthy",
                "note": "Top 2 cm slightly moist.",
            },
        )
        self.assertEqual(soil_res.status_code, 201)

        fert_res = client.post(
            f"/api/garden/plants/{pid}/check-in",
            headers={"X-CSRF-Token": csrf},
            json={
                "activity_type": "fertilizing",
                "temperature": 24.0,
                "note": "Added diluted organic liquid feed.",
            },
        )
        self.assertEqual(fert_res.status_code, 201)
        self.assertTrue(fert_res.get_json()["plant"]["temperature_known"])

        acts_res = client.get(f"/api/garden/plants/{pid}/activities")
        self.assertEqual(acts_res.status_code, 200)
        activities = acts_res.get_json()["activities"]
        act_types = {a["activity_type"] for a in activities}
        self.assertTrue({"watering", "soil_check", "fertilizing"}.issubset(act_types))

        with self.app.app_context():
            fert_action = CareAction.query.filter_by(
                plant_id=pid, action_type="fertilizing"
            ).first()
            self.assertIsNotNone(fert_action)
            self.assertEqual(fert_action.source, "user_reported")

    def test_04_monitoring_and_provenance_recommendations_never_fake_vision(self):
        client, _user, csrf = self._register_user("Monitor User", "monitor@example.com")
        created = client.post(
            "/api/garden/plants",
            headers={"X-CSRF-Token": csrf},
            json={
                "name": "Farm Tomato Plot",
                "environment": "farm",
                "location": "North Bed 2",
                "pot_or_area": "Raised soil plot",
                "soil_type": "Loamy mix",
                "soil_condition": "dry",
                "watering_frequency": 2,
                "temperature": None,
            },
        ).get_json()["plant"]
        pid = created["id"]

        mon_res = client.get(f"/api/garden/plants/{pid}/monitoring")
        self.assertEqual(mon_res.status_code, 200)
        body = mon_res.get_json()

        self.assertFalse(body["monitoring"]["moisture_is_measured"])
        self.assertEqual(body["monitoring"]["check_status"], "check_now")
        self.assertIn("Check whether watering is needed", body["monitoring"]["reminder_message"])

        recs = body["recommendations"]
        self.assertFalse(recs["vision_analyzed"])
        self.assertEqual(recs["visual_observations"], [])
        self.assertIn("No vision AI model", recs["visual_status_note"])
        self.assertGreaterEqual(len(recs["user_reported"]), 4)
        self.assertGreaterEqual(len(recs["ai_estimates"]), 2)
        self.assertGreaterEqual(len(recs["general_guidance"]), 2)
        self.assertTrue(
            any("unknown" in item["text"].lower() for item in recs["user_reported"])
        )

        garden_mon = client.get("/api/garden/monitoring")
        self.assertEqual(garden_mon.status_code, 200)
        gm_data = garden_mon.get_json()
        self.assertEqual(len(gm_data["overdue_checks"]), 1)
        self.assertEqual(gm_data["overdue_checks"][0]["plant_id"], pid)

    def test_05_photo_upload_validation_owner_isolation_and_delete(self):
        client_a, _user_a, csrf_a = self._register_user("Owner A", "ownera@example.com")
        client_b, _user_b, _csrf_b = self._register_user("Other B", "otherb@example.com")

        plant = client_a.post(
            "/api/garden/plants",
            headers={"X-CSRF-Token": csrf_a},
            json={"name": "Study Pothos", "location": "Desk"},
        ).get_json()["plant"]
        pid = plant["id"]

        # Disguised non-image file rejected
        bad_res = client_a.post(
            f"/api/garden/plants/{pid}/photos",
            headers={"X-CSRF-Token": csrf_a},
            data={"file": (io.BytesIO(b"<html>not an image</html>"), "fake.jpg", "image/jpeg")},
            content_type="multipart/form-data",
        )
        self.assertEqual(bad_res.status_code, 400)

        # Oversized file (>5 MB) rejected
        big_res = client_a.post(
            f"/api/garden/plants/{pid}/photos",
            headers={"X-CSRF-Token": csrf_a},
            data={"file": (io.BytesIO(b"x" * (5 * 1024 * 1024 + 50)), "huge.png", "image/png")},
            content_type="multipart/form-data",
        )
        self.assertEqual(big_res.status_code, 413)

        # Valid PNG upload succeeds and logs visual_analyzed = False
        ok_res = client_a.post(
            f"/api/garden/plants/{pid}/photos",
            headers={"X-CSRF-Token": csrf_a},
            data={
                "file": (io.BytesIO(VALID_PNG_BYTES), "leaf.png", "image/png"),
                "caption": "Fresh leaf unfurling",
                "plant_condition": "new_growth",
            },
            content_type="multipart/form-data",
        )
        self.assertEqual(ok_res.status_code, 201)
        ok_data = ok_res.get_json()
        self.assertFalse(ok_data["vision_analyzed"])
        self.assertFalse(ok_data["photo"]["vision_analyzed"])
        self.assertEqual(ok_data["photo"]["analysis_type"], "none")
        photo_url = ok_data["photo"]["url"]
        photo_id = ok_data["photo"]["id"]
        saved_filename = ok_data["photo"]["filename"]

        # Owner can view uploaded photo safely
        fetch_owner = client_a.get(photo_url)
        self.assertEqual(fetch_owner.status_code, 200)
        self.assertEqual(fetch_owner.headers.get("X-Content-Type-Options"), "nosniff")
        fetch_owner.close()

        # Unauthenticated cannot access private photo
        self.assertEqual(self.app.test_client().get(photo_url).status_code, 401)

        # Other user cannot access or delete owner's photo
        self.assertEqual(client_b.get(photo_url).status_code, 404)
        self.assertEqual(client_b.get(f"/api/garden/plants/{pid}/photos").status_code, 404)

        # Owner deletes photo cleanly
        del_res = client_a.delete(
            f"/api/garden/plants/{pid}/photos/{photo_id}",
            headers={"X-CSRF-Token": csrf_a},
        )
        self.assertEqual(del_res.status_code, 200)
        self.assertFalse((self.upload_dir / saved_filename).exists())

    def test_06_safe_sqlite_migration_adds_manual_columns_and_backfills_demo_photos(self):
        legacy_dir = tempfile.TemporaryDirectory()
        try:
            legacy_db = Path(legacy_dir.name) / "legacy_pre_manual.db"
            conn = sqlite3.connect(legacy_db)
            conn.execute(
                """
                CREATE TABLE plants (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    user_id INTEGER,
                    is_demo BOOLEAN NOT NULL DEFAULT 0,
                    name VARCHAR(120) NOT NULL,
                    scientific_name VARCHAR(150),
                    plant_type VARCHAR(80) NOT NULL DEFAULT 'Tropical',
                    location VARCHAR(120) NOT NULL,
                    moisture FLOAT NOT NULL DEFAULT 50.0,
                    target_moisture_min FLOAT NOT NULL DEFAULT 40.0,
                    target_moisture_max FLOAT NOT NULL DEFAULT 70.0,
                    temperature FLOAT NOT NULL DEFAULT 22.0,
                    light_hours FLOAT NOT NULL DEFAULT 6.0,
                    health_score INTEGER NOT NULL DEFAULT 90,
                    status VARCHAR(40) NOT NULL DEFAULT 'Healthy',
                    watering_frequency INTEGER NOT NULL DEFAULT 5,
                    last_watered DATETIME,
                    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
                )
                """
            )
            conn.execute(
                """
                INSERT INTO plants (is_demo, user_id, name, location)
                VALUES (1, NULL, 'Monstera Deliciosa', 'Living Room')
                """
            )
            conn.execute(
                """
                INSERT INTO plants (is_demo, user_id, name, location)
                VALUES (0, 99, 'Custom Window Mint', 'Kitchen')
                """
            )
            conn.commit()
            conn.close()

            migrated_app = create_app(
                test_config={
                    "TESTING": True,
                    "SQLALCHEMY_DATABASE_URI": f"sqlite:///{legacy_db.as_posix()}",
                    "UPLOAD_FOLDER": str(self.upload_dir),
                },
                seed_on_init=False,
            )
            with migrated_app.app_context():
                try:
                    demo_p = Plant.query.filter_by(name="Monstera Deliciosa").first()
                    personal_p = Plant.query.filter_by(name="Custom Window Mint").first()
                    self.assertIsNotNone(demo_p)
                    self.assertIsNotNone(personal_p)
                    self.assertEqual(demo_p.photo_url, "/images/plants/monstera.jpg")
                    self.assertEqual(personal_p.environment, "indoor")
                    self.assertEqual(personal_p.soil_condition, "not_checked")
                finally:
                    db.session.remove()
                    db.engine.dispose()
        finally:
            legacy_dir.cleanup()


if __name__ == "__main__":
    unittest.main(verbosity=2)
