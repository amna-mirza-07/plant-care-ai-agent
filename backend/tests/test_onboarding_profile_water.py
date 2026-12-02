import sqlite3
import sys
import tempfile
import unittest
from pathlib import Path

BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app import create_app  # noqa: E402
from database import db  # noqa: E402
from models import CareAction, Plant, SensorReading, User  # noqa: E402


class TestOnboardingProfilePreferencesAndWatering(unittest.TestCase):
    def setUp(self):
        self.tmp_dir = tempfile.TemporaryDirectory()
        self.db_path = Path(self.tmp_dir.name) / "test_milestone3.db"
        self.db_uri = f"sqlite:///{self.db_path.as_posix()}"
        self.app = create_app(
            test_config={
                "TESTING": True,
                "DEMO_READ_ONLY": True,
                "SQLALCHEMY_DATABASE_URI": self.db_uri,
                "SECRET_KEY": "milestone3-test-secret",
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

    def test_01_empty_garden_onboarding_and_repeated_rejection(self):
        client, _user, csrf = self._register_user("Empty User", "empty@example.com")

        res = client.post(
            "/api/garden/onboarding",
            headers={"X-CSRF-Token": csrf},
            json={"choice": "empty"},
        )
        self.assertEqual(res.status_code, 200)
        data = res.get_json()
        self.assertTrue(data["success"])
        self.assertEqual(data["choice"], "empty")
        self.assertTrue(data["user"]["onboarding_completed"])
        self.assertEqual(data["count"], 0)
        self.assertEqual(data["plants"], [])

        # Repeated onboarding (even switching to starter) must be rejected without creating plants
        repeat_res = client.post(
            "/api/garden/onboarding",
            headers={"X-CSRF-Token": csrf},
            json={"choice": "starter"},
        )
        self.assertEqual(repeat_res.status_code, 409)
        self.assertEqual(client.get("/api/garden/plants").get_json()["count"], 0)

    def test_02_starter_garden_copying_independent_from_demo_and_no_duplicates(self):
        client, user, csrf = self._register_user("Starter User", "starter@example.com")

        res = client.post(
            "/api/garden/onboarding",
            headers={"X-CSRF-Token": csrf},
            json={"choice": "starter"},
        )
        self.assertEqual(res.status_code, 201)
        data = res.get_json()
        self.assertEqual(data["choice"], "starter")
        self.assertTrue(data["user"]["onboarding_completed"])
        self.assertEqual(data["count"], 6)
        self.assertEqual(len(data["plants"]), 6)

        # All cloned plants are independent personal records
        demo_ids = {1, 2, 3, 4, 5, 6}
        cloned_ids = {p["id"] for p in data["plants"]}
        self.assertTrue(cloned_ids.isdisjoint(demo_ids))
        for p in data["plants"]:
            self.assertEqual(p["user_id"], user["id"])
            self.assertFalse(p["is_demo"])

        # Editing & deleting a cloned starter plant leaves shared demo plants untouched
        first_cloned_id = data["plants"][0]["id"]
        edit_res = client.patch(
            f"/api/garden/plants/{first_cloned_id}",
            headers={"X-CSRF-Token": csrf},
            json={"name": "My Renamed Monstera"},
        )
        self.assertEqual(edit_res.status_code, 200)

        demo_plants = self.app.test_client().get("/api/garden/demo").get_json()["plants"]
        self.assertEqual(len(demo_plants), 6)
        self.assertEqual(demo_plants[0]["name"], "Monstera Deliciosa")

        # Repeated starter onboarding must fail and never duplicate plants
        repeat_res = client.post(
            "/api/garden/onboarding",
            headers={"X-CSRF-Token": csrf},
            json={"choice": "starter"},
        )
        self.assertEqual(repeat_res.status_code, 409)
        self.assertEqual(client.get("/api/garden/plants").get_json()["count"], 6)

        # Invalid onboarding fields/choices rejected
        client2, _u2, csrf2 = self._register_user("Bad Onboard", "badonboard@example.com")
        self.assertEqual(
            client2.post(
                "/api/garden/onboarding",
                headers={"X-CSRF-Token": csrf2},
                json={"choice": "invalid"},
            ).status_code,
            400,
        )
        self.assertEqual(
            client2.post(
                "/api/garden/onboarding",
                headers={"X-CSRF-Token": csrf2},
                json={"choice": "empty", "user_id": 1},
            ).status_code,
            400,
        )

    def test_03_unauthenticated_access_rejected(self):
        anon = self.app.test_client()
        self.assertEqual(
            anon.post("/api/garden/onboarding", json={"choice": "empty"}).status_code,
            401,
        )
        self.assertEqual(
            anon.put("/api/auth/growing-profile", json={"space_type": "indoor"}).status_code,
            401,
        )
        self.assertEqual(
            anon.patch("/api/auth/preferences", json={"temp_unit": "F"}).status_code,
            401,
        )
        self.assertEqual(
            anon.post("/api/garden/plants/1/water", json={}).status_code,
            401,
        )

    def test_04_growing_profile_validation_defaults_and_isolation(self):
        client_a, _user_a, csrf_a = self._register_user("Grower A", "grower_a@example.com")
        client_b, _user_b, _csrf_b = self._register_user("Grower B", "grower_b@example.com")

        # Valid update with farm-ready option and defaults applied
        res = client_a.put(
            "/api/auth/growing-profile",
            headers={"X-CSRF-Token": csrf_a},
            json={
                "growing_region": "  Austin, TX ",
                "space_type": "Farm",
                "sunlight_level": "Full_Sun",
                "available_space": "acreage",
                "experience_level": "intermediate",
                "preferred_categories": ["vegetables", "herbs", "vegetables"],
                "care_time": "daily",
            },
        )
        self.assertEqual(res.status_code, 200)
        user_data = res.get_json()["user"]
        self.assertEqual(user_data["growing_region"], "Austin, TX")
        self.assertEqual(user_data["space_type"], "farm")
        self.assertEqual(user_data["sunlight_level"], "full_sun")
        self.assertEqual(user_data["available_space"], "acreage")
        self.assertEqual(user_data["experience_level"], "intermediate")
        self.assertEqual(user_data["preferred_categories"], ["vegetables", "herbs"])
        self.assertEqual(user_data["care_time"], "daily")
        self.assertNotIn("password_hash", str(user_data))

        # User B's profile remains completely isolated
        b_me = client_b.get("/api/auth/me").get_json()["user"]
        self.assertIsNone(b_me["growing_region"])
        self.assertIsNone(b_me["space_type"])

        # Safe defaults when omitted on a fresh user
        res_b = client_b.put(
            "/api/auth/growing-profile",
            headers={"X-CSRF-Token": client_b.get("/api/auth/csrf").get_json()["csrf_token"]},
            json={"space_type": "balcony"},
        )
        self.assertEqual(res_b.status_code, 200)
        b_updated = res_b.get_json()["user"]
        self.assertEqual(b_updated["space_type"], "balcony")
        self.assertEqual(b_updated["available_space"], "medium")
        self.assertEqual(b_updated["experience_level"], "beginner")
        self.assertEqual(b_updated["care_time"], "moderate")

        # Invalid & unexpected fields rejected
        invalid_profiles = [
            {"space_type": "submarine"},
            {"sunlight_level": "laser"},
            {"available_space": "planet"},
            {"experience_level": "grandmaster"},
            {"preferred_categories": "herbs"},
            {"preferred_categories": ["unknown_cat"]},
            {"user_id": 999, "space_type": "indoor"},
            {"email": "hack@example.com"},
        ]
        for bad in invalid_profiles:
            r = client_a.put(
                "/api/auth/growing-profile",
                headers={"X-CSRF-Token": csrf_a},
                json=bad,
            )
            self.assertEqual(r.status_code, 400, f"Expected 400 for {bad}")

    def test_05_preferences_validation_and_isolation(self):
        client_a, _user_a, csrf_a = self._register_user("Pref A", "pref_a@example.com")
        client_b, _user_b, _csrf_b = self._register_user("Pref B", "pref_b@example.com")

        res = client_a.patch(
            "/api/auth/preferences",
            headers={"X-CSRF-Token": csrf_a},
            json={
                "temp_unit": "f",
                "reminders_enabled": False,
                "notifications_enabled": False,
                "reminder_frequency": "weekly",
                "language": "EN",
            },
        )
        self.assertEqual(res.status_code, 200)
        data = res.get_json()
        self.assertEqual(data["user"]["temp_unit"], "F")
        self.assertFalse(data["user"]["reminders_enabled"])
        self.assertFalse(data["user"]["notifications_enabled"])
        self.assertEqual(data["user"]["reminder_frequency"], "weekly")
        self.assertEqual(data["user"]["language"], "en")
        serialized = str(data)
        self.assertNotIn("password_hash", serialized)
        self.assertNotIn("csrf_token", serialized)
        self.assertNotIn("session_token", serialized)

        # User B preferences remain untouched defaults
        b_user = client_b.get("/api/auth/me").get_json()["user"]
        self.assertEqual(b_user["temp_unit"], "C")
        self.assertTrue(b_user["reminders_enabled"])
        self.assertTrue(b_user["notifications_enabled"])
        self.assertEqual(b_user["reminder_frequency"], "daily")

        # Reject empty, invalid, and unexpected preference fields
        bad_prefs = [
            {},
            {"temp_unit": "K"},
            {"reminders_enabled": "yes"},
            {"notifications_enabled": 1},
            {"reminder_frequency": "hourly"},
            {"language": "klingon"},
            {"is_admin": True},
            {"password_hash": "fake"},
            {"user_id": 2},
        ]
        for bad in bad_prefs:
            r = client_a.patch(
                "/api/auth/preferences",
                headers={"X-CSRF-Token": csrf_a},
                json=bad,
            )
            self.assertEqual(r.status_code, 400, f"Expected 400 for {bad}")

    def test_06_watering_personal_plant_updates_history_and_blocks_duplicates(self):
        client_a, _user_a, csrf_a = self._register_user("Water A", "water_a@example.com")

        create_res = client_a.post(
            "/api/garden/plants",
            headers={"X-CSRF-Token": csrf_a},
            json={
                "name": "Thirsty Tomato",
                "plant_type": "Vegetable",
                "location": "Patio",
                "moisture": 28.0,
                "target_moisture_min": 50.0,
                "target_moisture_max": 75.0,
            },
        )
        self.assertEqual(create_res.status_code, 201)
        pid = create_res.get_json()["plant"]["id"]

        # Trigger low-moisture alert via sensor reading
        client_a.post(
            f"/api/sensors/{pid}",
            headers={"X-CSRF-Token": csrf_a},
            json={"moisture": 28.0},
        )

        # Invalid watering inputs rejected
        self.assertEqual(
            client_a.post(
                f"/api/garden/plants/{pid}/water",
                headers={"X-CSRF-Token": csrf_a},
                json={"amount_ml": -50},
            ).status_code,
            400,
        )
        self.assertEqual(
            client_a.post(
                f"/api/garden/plants/{pid}/water",
                headers={"X-CSRF-Token": csrf_a},
                json={"moisture_after": 10.0},
            ).status_code,
            400,
        )
        self.assertEqual(
            client_a.post(
                f"/api/garden/plants/{pid}/water",
                headers={"X-CSRF-Token": csrf_a},
                json={"user_id": 999},
            ).status_code,
            400,
        )

        # Successful watering
        water_res = client_a.post(
            f"/api/garden/plants/{pid}/water",
            headers={"X-CSRF-Token": csrf_a},
            json={"amount_ml": 350, "note": "Morning soak"},
        )
        self.assertEqual(water_res.status_code, 200)
        wdata = water_res.get_json()
        self.assertGreaterEqual(wdata["plant"]["moisture"], 50.0)
        self.assertEqual(wdata["plant"]["status"], "Healthy")
        self.assertIsNotNone(wdata["plant"]["last_watered"])
        self.assertEqual(wdata["care_action"]["action_type"], "water")
        self.assertEqual(wdata["care_action"]["description"], "Morning soak")

        # Open low_moisture alert was resolved and history recorded
        self.assertEqual(
            client_a.get(f"/api/alerts?resolved=false&plant_id={pid}").get_json()["count"],
            0,
        )
        with self.app.app_context():
            self.assertEqual(CareAction.query.filter_by(plant_id=pid, action_type="water").count(), 1)
            self.assertGreaterEqual(SensorReading.query.filter_by(plant_id=pid, source="real").count(), 2)

        # Duplicate rapid watering prevented
        dup_water = client_a.post(
            f"/api/garden/plants/{pid}/water",
            headers={"X-CSRF-Token": csrf_a},
            json={},
        )
        self.assertEqual(dup_water.status_code, 409)

    def test_07_watering_demo_or_other_users_plant_rejected(self):
        client_a, _user_a, csrf_a = self._register_user("Owner A", "owner_w@example.com")
        client_b, _user_b, csrf_b = self._register_user("Other B", "other_w@example.com")

        plant_a = client_a.post(
            "/api/garden/plants",
            headers={"X-CSRF-Token": csrf_a},
            json={"name": "A's Pepper", "location": "Balcony", "moisture": 35.0},
        ).get_json()["plant"]

        # User B cannot water User A's plant
        self.assertEqual(
            client_b.post(
                f"/api/garden/plants/{plant_a['id']}/water",
                headers={"X-CSRF-Token": csrf_b},
                json={},
            ).status_code,
            404,
        )
        # Authenticated user cannot water demo plant (id=2 is Fiddle Leaf Fig needing water)
        self.assertEqual(
            client_a.post(
                "/api/garden/plants/2/water",
                headers={"X-CSRF-Token": csrf_a},
                json={},
            ).status_code,
            404,
        )

        # Demo plant #2 remains unchanged at 34.0%
        demo_plants = self.app.test_client().get("/api/garden/demo").get_json()["plants"]
        fiddle = next(p for p in demo_plants if p["id"] == 2)
        self.assertEqual(fiddle["moisture"], 34.0)

    def test_08_incremental_users_migration_preserves_existing_data(self):
        legacy_db = Path(self.tmp_dir.name) / "legacy_users.db"
        conn = sqlite3.connect(legacy_db)
        try:
            conn.execute(
                """
                CREATE TABLE users (
                    id INTEGER PRIMARY KEY,
                    name VARCHAR(120) NOT NULL,
                    email VARCHAR(254) NOT NULL UNIQUE,
                    password_hash VARCHAR(255) NOT NULL,
                    onboarding_completed BOOLEAN NOT NULL DEFAULT 0,
                    temp_unit VARCHAR(8) NOT NULL DEFAULT 'C',
                    reminders_enabled BOOLEAN NOT NULL DEFAULT 1,
                    growing_region VARCHAR(120),
                    space_type VARCHAR(40),
                    sunlight_level VARCHAR(40),
                    preferred_categories TEXT NOT NULL DEFAULT '[]',
                    care_time VARCHAR(40),
                    created_at DATETIME NOT NULL
                )
                """
            )
            conn.execute(
                """
                INSERT INTO users (id, name, email, password_hash, created_at)
                VALUES (1, 'Early User', 'early@example.com', 'hash_placeholder', '2026-01-01T00:00:00+00:00')
                """
            )
            conn.commit()
        finally:
            conn.close()

        migrated_app = create_app(
            test_config={
                "TESTING": True,
                "DEMO_READ_ONLY": True,
                "SQLALCHEMY_DATABASE_URI": f"sqlite:///{legacy_db.as_posix()}",
                "SECRET_KEY": "migrate-users-test",
            },
            seed_on_init=True,
        )
        try:
            with migrated_app.app_context():
                user = db.session.get(User, 1)
                self.assertIsNotNone(user)
                self.assertEqual(user.email, "early@example.com")
                self.assertEqual(user.language, "en")
                self.assertTrue(user.notifications_enabled)
                self.assertEqual(user.reminder_frequency, "daily")
                self.assertEqual(Plant.query.filter_by(is_demo=True).count(), 6)
        finally:
            with migrated_app.app_context():
                db.session.remove()
                db.engine.dispose()


if __name__ == "__main__":
    unittest.main(verbosity=2)
