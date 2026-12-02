import sqlite3
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app import create_app  # noqa: E402
from database import db, seed_demo_data  # noqa: E402
from models import Alert, CareAction, Plant, SensorReading  # noqa: E402
from services.groq_service import GroqService  # noqa: E402
from simulator import simulation_service  # noqa: E402


class TestPersonalGardensAndDemoIsolation(unittest.TestCase):
    def setUp(self):
        self.tmp_dir = tempfile.TemporaryDirectory()
        self.db_path = Path(self.tmp_dir.name) / "test_garden_isolation.db"
        self.db_uri = f"sqlite:///{self.db_path.as_posix()}"
        self.app = create_app(
            test_config={
                "TESTING": True,
                "DEMO_READ_ONLY": True,
                "SQLALCHEMY_DATABASE_URI": self.db_uri,
                "SECRET_KEY": "garden-isolation-test-secret",
            },
            seed_on_init=True,
        )
        self._reset_sim_singleton()

    def tearDown(self):
        self._reset_sim_singleton()
        with self.app.app_context():
            db.session.remove()
            db.engine.dispose()
        self.tmp_dir.cleanup()

    @staticmethod
    def _reset_sim_singleton():
        with simulation_service._lock:
            simulation_service._engine = None
            simulation_service._owner_user_id = None

    def _register_and_login(self, name: str, email: str, password: str = "GardenPass123"):
        client = self.app.test_client()
        res = client.post(
            "/api/auth/register",
            json={"name": name, "email": email, "password": password},
        )
        self.assertEqual(res.status_code, 201)
        data = res.get_json()
        return client, data["user"], data["csrf_token"]

    def _create_personal_plant(self, client, csrf_token: str, name: str = "My Basil"):
        return client.post(
            "/api/garden/plants",
            headers={"X-CSRF-Token": csrf_token},
            json={
                "name": name,
                "scientific_name": "Ocimum basilicum",
                "plant_type": "Herb",
                "location": "Kitchen Sill",
                "moisture": 42.0,
                "target_moisture_min": 45.0,
                "target_moisture_max": 70.0,
                "temperature": 22.0,
                "light_hours": 6.0,
                "watering_frequency": 3,
                # Attempted spoofing must be ignored
                "user_id": 9999,
                "id": 9999,
                "is_demo": True,
            },
        )

    def test_01_personal_garden_crud_and_spoofed_fields_ignored(self):
        client_a, user_a, csrf_a = self._register_and_login("User A", "a@example.com")

        create_res = self._create_personal_plant(client_a, csrf_a, name="A's Rosemary")
        self.assertEqual(create_res.status_code, 201)
        plant = create_res.get_json()["plant"]
        self.assertEqual(plant["name"], "A's Rosemary")
        self.assertEqual(plant["user_id"], user_a["id"])
        self.assertNotEqual(plant["user_id"], 9999)
        self.assertNotEqual(plant["id"], 9999)
        self.assertFalse(plant["is_demo"])

        list_res = client_a.get("/api/garden/plants")
        self.assertEqual(list_res.status_code, 200)
        self.assertEqual(list_res.get_json()["count"], 1)

        get_res = client_a.get(f"/api/garden/plants/{plant['id']}")
        self.assertEqual(get_res.status_code, 200)
        self.assertEqual(get_res.get_json()["plant"]["name"], "A's Rosemary")

        patch_res = client_a.patch(
            f"/api/garden/plants/{plant['id']}",
            headers={"X-CSRF-Token": csrf_a},
            json={"location": "Balcony Shelf", "moisture": 58.0, "is_demo": True, "user_id": 9999},
        )
        self.assertEqual(patch_res.status_code, 200)
        updated = patch_res.get_json()["plant"]
        self.assertEqual(updated["location"], "Balcony Shelf")
        self.assertEqual(updated["user_id"], user_a["id"])
        self.assertFalse(updated["is_demo"])

        put_res = client_a.put(
            f"/api/garden/plants/{plant['id']}",
            headers={"X-CSRF-Token": csrf_a},
            json={"name": "A's Big Rosemary"},
        )
        self.assertEqual(put_res.status_code, 200)
        self.assertEqual(put_res.get_json()["plant"]["name"], "A's Big Rosemary")

        del_res = client_a.delete(
            f"/api/garden/plants/{plant['id']}",
            headers={"X-CSRF-Token": csrf_a},
        )
        self.assertEqual(del_res.status_code, 200)
        self.assertEqual(client_a.get(f"/api/garden/plants/{plant['id']}").status_code, 404)

    def test_02_cross_user_isolation_returns_consistent_404(self):
        client_a, _user_a, csrf_a = self._register_and_login("User A", "ua@example.com")
        client_b, _user_b, csrf_b = self._register_and_login("User B", "ub@example.com")

        plant_a = self._create_personal_plant(client_a, csrf_a, name="A Secret Orchid").get_json()["plant"]
        pid_a = plant_a["id"]

        # User B gets consistent 404 (no enumeration vs missing ID) on User A's plant
        b_get = client_b.get(f"/api/garden/plants/{pid_a}")
        b_missing = client_b.get("/api/garden/plants/888888")
        self.assertEqual(b_get.status_code, 404)
        self.assertEqual(b_missing.status_code, 404)
        self.assertEqual(b_get.get_json()["error"], b_missing.get_json()["error"])

        self.assertEqual(
            client_b.put(
                f"/api/garden/plants/{pid_a}",
                headers={"X-CSRF-Token": csrf_b},
                json={"name": "Hijacked"},
            ).status_code,
            404,
        )
        self.assertEqual(
            client_b.patch(
                f"/api/garden/plants/{pid_a}",
                headers={"X-CSRF-Token": csrf_b},
                json={"name": "Hijacked"},
            ).status_code,
            404,
        )
        self.assertEqual(
            client_b.delete(
                f"/api/garden/plants/{pid_a}",
                headers={"X-CSRF-Token": csrf_b},
            ).status_code,
            404,
        )
        # Legacy routes also block User B with 404
        self.assertEqual(client_b.get(f"/api/plants/{pid_a}").status_code, 404)
        self.assertEqual(
            client_b.put(
                f"/api/plants/{pid_a}",
                headers={"X-CSRF-Token": csrf_b},
                json={"moisture": 99.0},
            ).status_code,
            404,
        )
        self.assertEqual(
            client_b.delete(
                f"/api/plants/{pid_a}",
                headers={"X-CSRF-Token": csrf_b},
            ).status_code,
            404,
        )

    def test_03_unauthenticated_access_to_personal_garden_rejected(self):
        anon = self.app.test_client()
        self.assertEqual(anon.get("/api/garden/plants").status_code, 401)
        self.assertEqual(anon.post("/api/garden/plants", json={"name": "X", "location": "Y", "moisture": 50}).status_code, 401)
        self.assertEqual(anon.get("/api/garden/plants/1").status_code, 401)
        self.assertEqual(anon.put("/api/garden/plants/1", json={"name": "X"}).status_code, 401)
        self.assertEqual(anon.patch("/api/garden/plants/1", json={"name": "X"}).status_code, 401)
        self.assertEqual(anon.delete("/api/garden/plants/1").status_code, 401)
        self.assertEqual(anon.get("/api/garden/dashboard").status_code, 401)

    def test_04_public_demo_garden_read_only_and_isolated_from_private_plants(self):
        client_a, _user_a, csrf_a = self._register_and_login("User A", "demo_iso@example.com")
        private_plant = self._create_personal_plant(client_a, csrf_a, name="Private Mint").get_json()["plant"]

        anon = self.app.test_client()
        demo_res = anon.get("/api/garden/demo")
        self.assertEqual(demo_res.status_code, 200)
        demo_data = demo_res.get_json()
        self.assertTrue(demo_data["is_demo"])
        self.assertTrue(demo_data["read_only"])
        self.assertEqual(demo_data["count"], 6)
        self.assertEqual(demo_data["dashboard"]["total_plants"], 6)
        demo_names = [p["name"] for p in demo_data["plants"]]
        self.assertNotIn("Private Mint", demo_names)
        self.assertTrue(all(p["is_demo"] for p in demo_data["plants"]))

        # Demo endpoint does not allow mutation methods
        self.assertEqual(anon.post("/api/garden/demo", json={}).status_code, 405)
        self.assertEqual(anon.put("/api/garden/demo", json={}).status_code, 405)
        self.assertEqual(anon.delete("/api/garden/demo").status_code, 405)

        # Demo plant IDs (1..6) cannot be mutated or deleted by anon or authenticated users
        demo_id = demo_data["plants"][0]["id"]
        self.assertEqual(anon.put(f"/api/plants/{demo_id}", json={"moisture": 10.0}).status_code, 403)
        self.assertEqual(anon.delete(f"/api/plants/{demo_id}").status_code, 403)
        self.assertEqual(
            anon.post(
                "/api/care-actions",
                json={"plant_id": demo_id, "action_type": "water", "description": "Hack"},
            ).status_code,
            403,
        )
        self.assertEqual(anon.post(f"/api/sensors/{demo_id}", json={"moisture": 12.0}).status_code, 403)

        # Authenticated user cannot mutate or access demo plants via personal or legacy APIs
        self.assertEqual(client_a.get(f"/api/garden/plants/{demo_id}").status_code, 404)
        self.assertEqual(
            client_a.put(
                f"/api/plants/{demo_id}",
                headers={"X-CSRF-Token": csrf_a},
                json={"moisture": 10.0},
            ).status_code,
            403,
        )
        self.assertEqual(
            client_a.delete(
                f"/api/plants/{demo_id}",
                headers={"X-CSRF-Token": csrf_a},
            ).status_code,
            403,
        )
        # Unauthenticated cannot access private plant via legacy routes
        self.assertEqual(anon.get(f"/api/plants/{private_plant['id']}").status_code, 404)

    def test_05_sensors_alerts_care_actions_and_dashboard_isolated(self):
        client_a, _user_a, csrf_a = self._register_and_login("User A", "dash_a@example.com")
        client_b, _user_b, csrf_b = self._register_and_login("User B", "dash_b@example.com")

        plant_a = self._create_personal_plant(client_a, csrf_a, name="A Dry Fern").get_json()["plant"]
        pid_a = plant_a["id"]

        # Trigger a low-moisture alert and care action on User A's plant
        s_res = client_a.post(
            f"/api/sensors/{pid_a}",
            headers={"X-CSRF-Token": csrf_a},
            json={"moisture": 25.0, "temperature": 22.0, "light_level": 5.0},
        )
        self.assertEqual(s_res.status_code, 201)

        ca_res = client_a.post(
            "/api/care-actions",
            headers={"X-CSRF-Token": csrf_a},
            json={
                "plant_id": pid_a,
                "action_type": "mist",
                "description": "Misted A Dry Fern",
            },
        )
        self.assertEqual(ca_res.status_code, 201)

        # User A dashboard sees only User A's plant, alert, and care action (not demo's 6 plants/2 alerts)
        dash_a = client_a.get("/api/garden/dashboard").get_json()
        self.assertEqual(dash_a["total_plants"], 1)
        self.assertEqual(dash_a["active_alerts_count"], 1)
        self.assertEqual(len(dash_a["recent_care_activities"]), 1)
        self.assertEqual(dash_a["plant_summaries"][0]["name"], "A Dry Fern")

        # User B dashboard sees 0 plants, 0 alerts, 0 care actions
        dash_b = client_b.get("/api/garden/dashboard").get_json()
        self.assertEqual(dash_b["total_plants"], 0)
        self.assertEqual(dash_b["active_alerts_count"], 0)
        self.assertEqual(len(dash_b["recent_care_activities"]), 0)

        # User B and anon cannot access or mutate User A's sensors, alerts, or care actions
        alert_a_id = dash_a["active_alerts"][0]["id"]
        self.assertEqual(client_b.get(f"/api/sensors/{pid_a}").status_code, 404)
        self.assertEqual(
            client_b.post(
                f"/api/sensors/{pid_a}",
                headers={"X-CSRF-Token": csrf_b},
                json={"moisture": 60.0},
            ).status_code,
            404,
        )
        self.assertEqual(client_b.get(f"/api/alerts?plant_id={pid_a}").status_code, 404)
        self.assertEqual(client_b.get("/api/alerts").get_json()["count"], 0)
        self.assertEqual(
            client_b.patch(
                f"/api/alerts/{alert_a_id}/resolve",
                headers={"X-CSRF-Token": csrf_b},
            ).status_code,
            404,
        )
        self.assertEqual(client_b.get("/api/care-actions").get_json()["count"], 0)
        self.assertEqual(
            client_b.post(
                "/api/care-actions",
                headers={"X-CSRF-Token": csrf_b},
                json={"plant_id": pid_a, "action_type": "water", "description": "Steal"},
            ).status_code,
            404,
        )

        anon = self.app.test_client()
        self.assertEqual(anon.get(f"/api/sensors/{pid_a}").status_code, 404)
        self.assertEqual(anon.get(f"/api/alerts?plant_id={pid_a}").status_code, 404)
        self.assertEqual(anon.patch(f"/api/alerts/{alert_a_id}/resolve").status_code, 401)
        demo_dash = anon.get("/api/dashboard").get_json()
        self.assertEqual(demo_dash["total_plants"], 6)
        self.assertEqual(demo_dash["active_alerts_count"], 2)

    def test_06_ai_and_agent_endpoints_enforce_ownership(self):
        client_a, _user_a, csrf_a = self._register_and_login("User A", "ai_a@example.com")
        client_b, _user_b, csrf_b = self._register_and_login("User B", "ai_b@example.com")

        plant_a = self._create_personal_plant(client_a, csrf_a, name="A's Monstera").get_json()["plant"]
        pid_a = plant_a["id"]

        # User A can run agent analyze & compare on their own plant
        sr_res = client_a.post(
            f"/api/agents/simple-reflex/analyze/{pid_a}",
            headers={"X-CSRF-Token": csrf_a},
            json={},
        )
        self.assertEqual(sr_res.status_code, 200)

        comp_res = client_a.post(
            "/api/agents/compare",
            headers={"X-CSRF-Token": csrf_a},
            json={"duration_hours": 3, "seed": 2},
        )
        self.assertEqual(comp_res.status_code, 200)
        eval_id = comp_res.get_json()["evaluation_id"]
        self.assertEqual(comp_res.get_json()["plant_ids"], [pid_a])

        with patch.object(
            GroqService,
            "generate_json",
            return_value={
                "answer": "A's Monstera needs water.",
                "recommendations": ["Water A's Monstera gently."],
            },
        ):
            ai_res = client_a.post(
                f"/api/ai/plants/{pid_a}/analyze",
                headers={"X-CSRF-Token": csrf_a},
                json={},
            )
            self.assertEqual(ai_res.status_code, 200)

        # User B cannot access User A's plant via AI or agent endpoints
        self.assertEqual(
            client_b.post(
                f"/api/ai/plants/{pid_a}/analyze",
                headers={"X-CSRF-Token": csrf_b},
                json={},
            ).status_code,
            404,
        )
        self.assertEqual(
            client_b.post(
                f"/api/ai/plants/{pid_a}/explain-decision",
                headers={"X-CSRF-Token": csrf_b},
                json={},
            ).status_code,
            404,
        )
        self.assertEqual(
            client_b.post(
                "/api/ai/chat",
                headers={"X-CSRF-Token": csrf_b},
                json={"plant_id": pid_a, "message": "Tell me about A's plant"},
            ).status_code,
            404,
        )
        self.assertEqual(
            client_b.post(
                f"/api/agents/simple-reflex/analyze/{pid_a}",
                headers={"X-CSRF-Token": csrf_b},
                json={},
            ).status_code,
            404,
        )
        self.assertEqual(client_b.get(f"/api/agents/decisions/{pid_a}").status_code, 404)
        self.assertEqual(client_b.get(f"/api/agents/memory/{pid_a}").status_code, 404)
        self.assertEqual(client_b.get(f"/api/agents/evaluation/{eval_id}").status_code, 404)

        # Authenticated user cannot mutate demo plant (id=1) via agent analyze/compare
        self.assertEqual(
            client_a.post(
                "/api/agents/model-based/analyze/1",
                headers={"X-CSRF-Token": csrf_a},
                json={},
            ).status_code,
            403,
        )
        self.assertEqual(
            client_a.post(
                "/api/agents/compare",
                headers={"X-CSRF-Token": csrf_a},
                json={"plant_ids": [1], "duration_hours": 3},
            ).status_code,
            403,
        )

        # Unauthenticated cannot view User A's plant via AI/agents or mutate demo via agents
        anon = self.app.test_client()
        self.assertEqual(anon.post(f"/api/ai/plants/{pid_a}/analyze", json={}).status_code, 404)
        self.assertEqual(anon.get(f"/api/agents/evaluation/{eval_id}").status_code, 404)
        self.assertEqual(anon.post("/api/agents/simple-reflex/analyze/1", json={}).status_code, 403)

    def test_07_simulator_cannot_mutate_other_user_or_demo_garden(self):
        client_a, _user_a, csrf_a = self._register_and_login("User A", "sim_a@example.com")
        client_b, _user_b, csrf_b = self._register_and_login("User B", "sim_b@example.com")

        plant_a = self._create_personal_plant(client_a, csrf_a, name="A Sim Plant").get_json()["plant"]
        pid_a = plant_a["id"]

        # Unauthenticated visitor cannot run or start simulator on demo plants
        anon = self.app.test_client()
        self.assertEqual(anon.post("/api/simulation/start", json={"plant_ids": [1]}).status_code, 403)
        self.assertEqual(anon.post("/api/simulation/run", json={}).status_code, 401)
        self.assertEqual(anon.get(f"/api/simulation/history/{pid_a}").status_code, 404)

        # Authenticated User A cannot simulate demo plant
        self.assertEqual(
            client_a.post(
                "/api/simulation/start",
                headers={"X-CSRF-Token": csrf_a},
                json={"plant_ids": [1]},
            ).status_code,
            403,
        )
        # Authenticated User B cannot simulate User A's plant
        self.assertEqual(
            client_b.post(
                "/api/simulation/start",
                headers={"X-CSRF-Token": csrf_b},
                json={"plant_ids": [pid_a]},
            ).status_code,
            404,
        )

        # User A starts simulation on their own garden
        start_a = client_a.post(
            "/api/simulation/start",
            headers={"X-CSRF-Token": csrf_a},
            json={"duration_hours": 3, "initial_moisture": 60.0, "seed": 5},
        )
        self.assertEqual(start_a.status_code, 201)
        self.assertEqual([p["plant_id"] for p in start_a.get_json()["plants"]], [pid_a])

        # User B cannot see status, step, or reset User A's simulation
        self.assertEqual(client_b.get("/api/simulation/status").get_json()["status"], "idle")
        self.assertEqual(
            client_b.post(
                "/api/simulation/step",
                headers={"X-CSRF-Token": csrf_b},
                json={},
            ).status_code,
            404,
        )
        self.assertEqual(
            client_b.post(
                "/api/simulation/reset",
                headers={"X-CSRF-Token": csrf_b},
            ).status_code,
            404,
        )

        # Demo plants remained untouched
        with self.app.app_context():
            demo_sim_readings = (
                SensorReading.query.join(Plant)
                .filter(Plant.is_demo.is_(True), SensorReading.source == "simulated")
                .count()
            )
            self.assertEqual(demo_sim_readings, 0)

    def test_08_legacy_sqlite_migration_preserves_plants_and_marks_demo(self):
        legacy_db_path = Path(self.tmp_dir.name) / "legacy_pre_phase2.db"
        conn = sqlite3.connect(legacy_db_path)
        try:
            conn.execute(
                """
                CREATE TABLE plants (
                    id INTEGER PRIMARY KEY,
                    name VARCHAR(120) NOT NULL,
                    scientific_name VARCHAR(150),
                    plant_type VARCHAR(80) NOT NULL,
                    location VARCHAR(120) NOT NULL,
                    moisture FLOAT NOT NULL,
                    target_moisture_min FLOAT NOT NULL,
                    target_moisture_max FLOAT NOT NULL,
                    temperature FLOAT NOT NULL,
                    light_hours FLOAT NOT NULL,
                    health_score INTEGER NOT NULL,
                    status VARCHAR(40) NOT NULL,
                    watering_frequency INTEGER NOT NULL,
                    last_watered DATETIME,
                    created_at DATETIME NOT NULL,
                    updated_at DATETIME NOT NULL
                )
                """
            )
            conn.execute(
                """
                INSERT INTO plants (
                    id, name, scientific_name, plant_type, location, moisture,
                    target_moisture_min, target_moisture_max, temperature, light_hours,
                    health_score, status, watering_frequency, created_at, updated_at
                ) VALUES (
                    1, 'Legacy Monstera', 'Monstera deliciosa', 'Tropical', 'Living Room',
                    66.0, 50.0, 75.0, 22.0, 6.0, 95, 'Healthy', 5,
                    '2026-01-01T00:00:00+00:00', '2026-01-01T00:00:00+00:00'
                )
                """
            )
            conn.commit()
        finally:
            conn.close()

        migrated_app = create_app(
            test_config={
                "TESTING": True,
                "DEMO_READ_ONLY": True,
                "SQLALCHEMY_DATABASE_URI": f"sqlite:///{legacy_db_path.as_posix()}",
                "SECRET_KEY": "migration-test-secret",
            },
            seed_on_init=True,
        )
        try:
            with migrated_app.app_context():
                self.assertEqual(Plant.query.count(), 1)
                legacy_plant = db.session.get(Plant, 1)
                self.assertIsNotNone(legacy_plant)
                self.assertEqual(legacy_plant.name, "Legacy Monstera")
                self.assertIsNone(legacy_plant.user_id)
                self.assertTrue(legacy_plant.is_demo)
                # Calling seed_demo_data again stays idempotent
                self.assertFalse(seed_demo_data())
        finally:
            with migrated_app.app_context():
                db.session.remove()
                db.engine.dispose()


if __name__ == "__main__":
    unittest.main(verbosity=2)
