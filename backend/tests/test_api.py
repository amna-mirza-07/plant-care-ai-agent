import os
import sys
import tempfile
import unittest
from pathlib import Path

BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app import create_app  # noqa: E402
from database import db, seed_demo_data  # noqa: E402
from models import AgentMemory, Alert, CareAction, Plant, SensorReading  # noqa: E402


class TestPlantCareBackend(unittest.TestCase):
    def setUp(self):
        self.tmp_dir = tempfile.TemporaryDirectory()
        self.db_path = Path(self.tmp_dir.name) / "test_plant_care.db"
        self.db_uri = f"sqlite:///{self.db_path.as_posix()}"
        self.app = create_app(
            test_config={
                "TESTING": True,
                "SQLALCHEMY_DATABASE_URI": self.db_uri,
            },
            seed_on_init=True,
        )
        self.client = self.app.test_client()

    def tearDown(self):
        with self.app.app_context():
            db.session.remove()
            db.engine.dispose()
        self.tmp_dir.cleanup()

    def test_01_health_endpoint_and_cors(self):
        res = self.client.get(
            "/api/health",
            headers={"Origin": "http://localhost:5173"},
        )
        self.assertEqual(res.status_code, 200)
        data = res.get_json()
        self.assertTrue(data["success"])
        self.assertEqual(data["status"], "ok")
        self.assertEqual(data["database"], "connected")
        self.assertEqual(
            res.headers.get("Access-Control-Allow-Origin"),
            "http://localhost:5173",
        )
        serialized = str(data)
        self.assertNotIn("GROQ_API_KEY", serialized)
        self.assertNotIn("SECRET_KEY", serialized)

    def test_02_seed_six_demo_plants_and_idempotency(self):
        res = self.client.get("/api/plants")
        self.assertEqual(res.status_code, 200)
        data = res.get_json()
        self.assertEqual(data["count"], 6)
        self.assertEqual(len(data["plants"]), 6)

        with self.app.app_context():
            inserted = seed_demo_data()
            self.assertFalse(inserted)
            self.assertEqual(Plant.query.count(), 6)
            self.assertGreaterEqual(SensorReading.query.count(), 18)

    def test_03_plants_crud_and_404(self):
        create_res = self.client.post(
            "/api/plants",
            json={
                "name": "Boston Fern",
                "scientific_name": "Nephrolepis exaltata",
                "plant_type": "Fern",
                "location": "Bathroom • Window",
                "moisture": 62.5,
                "target_moisture_min": 50,
                "target_moisture_max": 75,
                "temperature": 21.5,
                "light_hours": 4.0,
                "watering_frequency": 3,
            },
        )
        self.assertEqual(create_res.status_code, 201)
        created = create_res.get_json()["plant"]
        plant_id = created["id"]
        self.assertEqual(created["name"], "Boston Fern")
        self.assertEqual(created["status"], "Healthy")

        get_res = self.client.get(f"/api/plants/{plant_id}")
        self.assertEqual(get_res.status_code, 200)
        self.assertEqual(get_res.get_json()["plant"]["name"], "Boston Fern")

        update_res = self.client.put(
            f"/api/plants/{plant_id}",
            json={"moisture": 35.0, "location": "Living Room • Shelf"},
        )
        self.assertEqual(update_res.status_code, 200)
        updated = update_res.get_json()["plant"]
        self.assertEqual(updated["moisture"], 35.0)
        self.assertEqual(updated["status"], "Needs Water")
        self.assertEqual(updated["location"], "Living Room • Shelf")

        del_res = self.client.delete(f"/api/plants/{plant_id}")
        self.assertEqual(del_res.status_code, 200)
        self.assertEqual(del_res.get_json()["deleted_id"], plant_id)

        missing_res = self.client.get(f"/api/plants/{plant_id}")
        self.assertEqual(missing_res.status_code, 404)

        missing_put = self.client.put("/api/plants/99999", json={"moisture": 50})
        self.assertEqual(missing_put.status_code, 404)

        missing_del = self.client.delete("/api/plants/99999")
        self.assertEqual(missing_del.status_code, 404)

    def test_04_invalid_moisture_rejected(self):
        for bad_moisture in (-5, 101, 150, "wet", True):
            res = self.client.post(
                "/api/plants",
                json={
                    "name": "Invalid Plant",
                    "location": "Lab",
                    "moisture": bad_moisture,
                },
            )
            self.assertEqual(res.status_code, 400, f"Failed for {bad_moisture}")

        bad_range = self.client.post(
            "/api/plants",
            json={
                "name": "Bad Range",
                "location": "Lab",
                "moisture": 50,
                "target_moisture_min": 80,
                "target_moisture_max": 40,
            },
        )
        self.assertEqual(bad_range.status_code, 400)

        bad_update = self.client.put("/api/plants/1", json={"moisture": 120})
        self.assertEqual(bad_update.status_code, 400)

        with self.app.app_context():
            with self.assertRaises(ValueError):
                Plant(name="Direct Bad", location="Lab", moisture=-1)

    def test_05_sensors_save_retrieve_and_validate(self):
        res_get = self.client.get("/api/sensors/1")
        self.assertEqual(res_get.status_code, 200)
        initial_count = res_get.get_json()["count"]
        self.assertGreaterEqual(initial_count, 1)

        res_post = self.client.post(
            "/api/sensors/1",
            json={"moisture": 71.2, "temperature": 23.1, "light_level": 6.8},
        )
        self.assertEqual(res_post.status_code, 201)
        payload = res_post.get_json()
        self.assertEqual(payload["reading"]["moisture"], 71.2)
        self.assertEqual(payload["plant"]["moisture"], 71.2)

        res_after = self.client.get("/api/sensors/1")
        self.assertEqual(res_after.get_json()["count"], initial_count + 1)

        bad_sensor = self.client.post(
            "/api/sensors/1",
            json={"moisture": 105, "temperature": 22, "light_level": 5},
        )
        self.assertEqual(bad_sensor.status_code, 400)

        missing_sensor = self.client.get("/api/sensors/99999")
        self.assertEqual(missing_sensor.status_code, 404)

    def test_06_dashboard_calculations(self):
        res = self.client.get("/api/dashboard")
        self.assertEqual(res.status_code, 200)
        dash = res.get_json()
        self.assertEqual(dash["total_plants"], 6)
        self.assertEqual(dash["healthy_plants"], 4)
        self.assertEqual(dash["plants_needing_water"], 1)
        self.assertEqual(dash["plants_needing_attention"], 1)
        self.assertEqual(dash["average_moisture"], 50.0)
        self.assertEqual(dash["active_alerts_count"], 2)
        self.assertEqual(len(dash["active_alerts"]), 2)
        self.assertEqual(len(dash["plant_summaries"]), 6)
        self.assertGreaterEqual(len(dash["recent_care_activities"]), 2)

    def test_07_alerts_retrieve_and_resolve(self):
        res = self.client.get("/api/alerts?resolved=false")
        self.assertEqual(res.status_code, 200)
        alerts = res.get_json()["alerts"]
        self.assertEqual(len(alerts), 2)

        alert_id = alerts[0]["id"]
        patch_res = self.client.patch(f"/api/alerts/{alert_id}/resolve")
        self.assertEqual(patch_res.status_code, 200)
        self.assertTrue(patch_res.get_json()["alert"]["is_resolved"])

        res_open = self.client.get("/api/alerts?resolved=false")
        self.assertEqual(res_open.get_json()["count"], 1)

        missing_alert = self.client.patch("/api/alerts/99999/resolve")
        self.assertEqual(missing_alert.status_code, 404)

    def test_08_care_actions_save_and_retrieve(self):
        res_list = self.client.get("/api/care-actions")
        self.assertEqual(res_list.status_code, 200)
        initial_count = res_list.get_json()["count"]

        res_post = self.client.post(
            "/api/care-actions",
            json={
                "plant_id": 2,
                "action_type": "water",
                "description": "Watered Fiddle Leaf Fig (350 ml)",
                "moisture_before": 34.0,
                "moisture_after": 58.0,
            },
        )
        self.assertEqual(res_post.status_code, 201)
        data = res_post.get_json()
        self.assertEqual(data["care_action"]["moisture_after"], 58.0)
        self.assertEqual(data["plant"]["moisture"], 58.0)
        self.assertEqual(data["plant"]["status"], "Healthy")

        res_after = self.client.get("/api/care-actions")
        self.assertEqual(res_after.get_json()["count"], initial_count + 1)

        bad_action = self.client.post(
            "/api/care-actions",
            json={
                "plant_id": 2,
                "action_type": "water",
                "description": "Invalid moisture",
                "moisture_after": 120,
            },
        )
        self.assertEqual(bad_action.status_code, 400)

        missing_plant_action = self.client.post(
            "/api/care-actions",
            json={
                "plant_id": 99999,
                "action_type": "water",
                "description": "Unknown plant",
            },
        )
        self.assertEqual(missing_plant_action.status_code, 404)

    def test_09_agent_memory_and_cascade_delete(self):
        with self.app.app_context():
            plant = Plant(name="Cascade Test", location="Study", moisture=55.0)
            db.session.add(plant)
            db.session.flush()
            db.session.add(
                AgentMemory(
                    plant_id=plant.id,
                    memory_type="watering_pattern",
                    memory_data={"avg_days": 5, "confidence": 0.92},
                )
            )
            db.session.commit()
            pid = plant.id

        del_res = self.client.delete(f"/api/plants/{pid}")
        self.assertEqual(del_res.status_code, 200)
        with self.app.app_context():
            self.assertEqual(AgentMemory.query.filter_by(plant_id=pid).count(), 0)
            self.assertEqual(SensorReading.query.filter_by(plant_id=pid).count(), 0)

    def test_10_sqlite_persistence_across_restarts(self):
        post_res = self.client.post(
            "/api/plants",
            json={
                "name": "Persistent ZZ Plant",
                "location": "Hallway",
                "moisture": 42.0,
            },
        )
        self.assertEqual(post_res.status_code, 201)

        with self.app.app_context():
            db.session.remove()
            db.engine.dispose()

        restarted_app = create_app(
            test_config={
                "TESTING": True,
                "SQLALCHEMY_DATABASE_URI": self.db_uri,
            },
            seed_on_init=True,
        )
        restarted_client = restarted_app.test_client()
        res = restarted_client.get("/api/plants")
        self.assertEqual(res.status_code, 200)
        plants = res.get_json()["plants"]
        self.assertEqual(len(plants), 7)
        self.assertTrue(any(p["name"] == "Persistent ZZ Plant" for p in plants))

        with restarted_app.app_context():
            db.session.remove()
            db.engine.dispose()
        self.app = restarted_app


if __name__ == "__main__":
    unittest.main(verbosity=2)
