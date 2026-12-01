import random
import sys
import tempfile
import unittest
from pathlib import Path

BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app import create_app  # noqa: E402
from database import db  # noqa: E402
from models import AgentMemory, CareAction, Plant, SensorReading  # noqa: E402
from simulator import (  # noqa: E402
    EnvironmentConfig,
    PlantEnvironment,
    SimulationEngine,
    simulation_service,
)


class TestPlantSimulator(unittest.TestCase):
    def setUp(self):
        self.tmp_dir = tempfile.TemporaryDirectory()
        self.db_path = Path(self.tmp_dir.name) / "test_simulator.db"
        self.db_uri = f"sqlite:///{self.db_path.as_posix()}"
        self.app = create_app(
            test_config={
                "TESTING": True,
                "SQLALCHEMY_DATABASE_URI": self.db_uri,
            },
            seed_on_init=True,
        )
        self.client = self.app.test_client()
        with self.app.app_context():
            simulation_service.reset_simulation()

    def tearDown(self):
        with self.app.app_context():
            simulation_service.reset_simulation()
            db.session.remove()
            db.engine.dispose()
        self.tmp_dir.cleanup()

    def test_01_initial_moisture_and_clamping_bounds(self):
        config = EnvironmentConfig(seed=1)
        env = PlantEnvironment(config)
        self.assertEqual(config.initial_moisture, 60.0)

        # Lower clamp at 0%
        low_val, low_info = env.apply_moisture_step(
            current_moisture=3.0, natural_loss=8, rain_gain=0.0, manual_water=False
        )
        self.assertEqual(low_val, 0.0)
        self.assertEqual(low_info["moisture_after"], 0.0)

        # Upper clamp at 100%
        high_val, high_info = env.apply_moisture_step(
            current_moisture=85.0, natural_loss=3, rain_gain=20.0, manual_water=True
        )
        self.assertEqual(high_val, 100.0)
        self.assertEqual(high_info["watering_gain"], 25.0)

    def test_02_hourly_loss_rain_and_watering_math(self):
        config = EnvironmentConfig(
            duration_hours=10,
            initial_moisture=60.0,
            moisture_loss_min=3,
            moisture_loss_max=8,
            rain_probability=1.0,
            rain_moisture_gain=20.0,
            watering_moisture_gain=25.0,
            seed=1,
        )
        env = PlantEnvironment(config)
        seq = env.generate_sequence()
        self.assertEqual(len(seq), 10)
        for step in seq:
            self.assertGreaterEqual(step["natural_loss"], 3)
            self.assertLessEqual(step["natural_loss"], 8)
            self.assertTrue(step["rain_occurred"])
            self.assertEqual(step["rain_gain"], 20.0)

        # Verify exact watering +25% with no rain and fixed loss
        dry_env = PlantEnvironment(
            EnvironmentConfig(rain_probability=0.0, watering_moisture_gain=25.0, seed=1)
        )
        new_m, breakdown = dry_env.apply_moisture_step(
            current_moisture=50.0, natural_loss=5, rain_gain=0.0, manual_water=True
        )
        # 50 - 5 + 0 + 25 = 70
        self.assertEqual(new_m, 70.0)
        self.assertEqual(breakdown["watering_gain"], 25.0)

    def test_03_identical_seeds_produce_identical_sequences_without_global_rng(self):
        random.seed(999)
        before_state = random.getstate()

        seq_a = PlantEnvironment(EnvironmentConfig(duration_hours=24, seed=1)).generate_sequence()
        seq_b = PlantEnvironment(EnvironmentConfig(duration_hours=24, seed=1)).generate_sequence()
        seq_c = PlantEnvironment(EnvironmentConfig(duration_hours=24, seed=42)).generate_sequence()

        self.assertEqual(seq_a, seq_b)
        self.assertNotEqual(seq_a, seq_c)
        self.assertEqual(random.getstate(), before_state)

        # Verify rain occurs over a 24h sequence or larger sample at ~20%
        rain_count = sum(
            1
            for s in PlantEnvironment(
                EnvironmentConfig(duration_hours=200, rain_probability=0.20, seed=1)
            ).generate_sequence()
            if s["rain_occurred"]
        )
        self.assertGreater(rain_count, 15)
        self.assertLess(rain_count, 65)

    def test_04_multi_plant_independent_states_and_reusable_sequence(self):
        plants = [
            {
                "id": 1,
                "name": "Monstera",
                "target_moisture_min": 55.0,
                "target_moisture_max": 75.0,
            },
            {
                "id": 2,
                "name": "Snake Plant",
                "target_moisture_min": 20.0,
                "target_moisture_max": 40.0,
            },
        ]

        engine_a = SimulationEngine(
            plants=plants,
            config=EnvironmentConfig(duration_hours=24, initial_moisture=60.0, seed=1),
            initial_moistures={1: 60.0, 2: 35.0},
        )
        exported = engine_a.export_environmental_sequences()

        # Agent 1 (never waters) vs Agent 2 (waters plant 1 at hour 5) using exact same exported sequence
        engine_no_water = SimulationEngine(
            plants=plants,
            config=EnvironmentConfig(duration_hours=24, initial_moisture=60.0, seed=1),
            initial_moistures={1: 60.0, 2: 35.0},
            predefined_sequences=exported["sequences"],
        )
        engine_with_water = SimulationEngine(
            plants=plants,
            config=EnvironmentConfig(duration_hours=24, initial_moisture=60.0, seed=1),
            initial_moistures={1: 60.0, 2: 35.0},
            predefined_sequences=exported["sequences"],
        )

        engine_no_water.run_all()
        engine_with_water.run_all(water_schedule={5: [1]})

        # Environmental sequence inputs remain identical across both runs
        self.assertEqual(
            engine_no_water.export_environmental_sequences()["sequences"],
            engine_with_water.export_environmental_sequences()["sequences"],
        )
        # Plant 1 diverged solely because of watering; Plant 2 stayed identical
        self.assertNotEqual(
            engine_no_water.plant_states[1].moisture,
            engine_with_water.plant_states[1].moisture,
        )
        self.assertEqual(
            engine_no_water.plant_states[2].moisture,
            engine_with_water.plant_states[2].moisture,
        )
        self.assertEqual(len(engine_no_water.plant_states[1].history), 24)
        self.assertEqual(len(engine_no_water.plant_states[2].history), 24)

    def test_05_simulation_api_start_step_status_reset_and_history(self):
        # Status starts idle
        idle_res = self.client.get("/api/simulation/status")
        self.assertEqual(idle_res.status_code, 200)
        self.assertEqual(idle_res.get_json()["status"], "idle")

        # Cannot step before starting
        bad_step = self.client.post("/api/simulation/step", json={})
        self.assertEqual(bad_step.status_code, 400)

        # Start 4-hour simulation with initial moisture 60%
        start_res = self.client.post(
            "/api/simulation/start",
            json={"duration_hours": 4, "initial_moisture": 60.0, "seed": 1},
        )
        self.assertEqual(start_res.status_code, 201)
        start_data = start_res.get_json()
        self.assertEqual(start_data["status"], "running")
        self.assertEqual(len(start_data["plants"]), 6)
        for p in start_data["plants"]:
            self.assertEqual(p["moisture"], 60.0)

        # Prevent overlapping start or run
        overlap_start = self.client.post("/api/simulation/start", json={})
        self.assertEqual(overlap_start.status_code, 409)
        overlap_run = self.client.post("/api/simulation/run", json={})
        self.assertEqual(overlap_run.status_code, 409)

        # Step hour 1 with manual watering on plant 1 (+25%)
        step1 = self.client.post("/api/simulation/step", json={"water_plant_ids": [1]})
        self.assertEqual(step1.status_code, 200)
        step1_data = step1.get_json()
        self.assertEqual(step1_data["hour"], 1)
        p1_result = next(r for r in step1_data["results"] if r["plant_id"] == 1)
        self.assertTrue(p1_result["manual_water"])
        self.assertEqual(p1_result["watering_gain"], 25.0)

        # Step remaining 3 hours to completion
        for expected_hour in (2, 3, 4):
            step_res = self.client.post("/api/simulation/step", json={})
            self.assertEqual(step_res.status_code, 200)
            self.assertEqual(step_res.get_json()["hour"], expected_hour)

        status_done = self.client.get("/api/simulation/status").get_json()
        self.assertEqual(status_done["status"], "completed")
        self.assertEqual(status_done["current_step"], 4)

        # Reset does NOT delete historical simulated sensor readings
        reset_res = self.client.post("/api/simulation/reset")
        self.assertEqual(reset_res.status_code, 200)
        self.assertEqual(reset_res.get_json()["status"], "idle")
        self.assertEqual(reset_res.get_json()["preserved_simulated_readings"], 24)

        hist_res = self.client.get("/api/simulation/history/1")
        self.assertEqual(hist_res.status_code, 200)
        hist_data = hist_res.get_json()
        self.assertEqual(hist_data["count"], 4)
        self.assertTrue(all(r["source"] == "simulated" for r in hist_data["readings"]))

        missing_hist = self.client.get("/api/simulation/history/99999")
        self.assertEqual(missing_hist.status_code, 404)

    def test_06_full_24h_run_persists_readings_and_distinguishes_sources(self):
        # Verify real seeded readings exist first
        with self.app.app_context():
            initial_real_count = SensorReading.query.filter_by(source="real").count()
            self.assertGreaterEqual(initial_real_count, 18)

        run_res = self.client.post(
            "/api/simulation/run",
            json={"duration_hours": 24, "initial_moisture": 60.0, "seed": 1},
        )
        self.assertEqual(run_res.status_code, 200)
        run_data = run_res.get_json()
        self.assertEqual(run_data["status"], "completed")
        self.assertEqual(run_data["steps_executed"], 24)

        # 6 plants * 24 hourly steps = 144 simulated sensor readings in SQLite
        with self.app.app_context():
            sim_count = SensorReading.query.filter_by(source="simulated").count()
            real_count = SensorReading.query.filter_by(source="real").count()
            mem_count = AgentMemory.query.filter_by(
                memory_type="simulation_summary"
            ).count()
            self.assertEqual(sim_count, 144)
            self.assertEqual(real_count, initial_real_count)
            self.assertEqual(mem_count, 6)
            for reading in SensorReading.query.filter_by(source="simulated").all():
                self.assertGreaterEqual(reading.moisture, 0.0)
                self.assertLessEqual(reading.moisture, 100.0)

        # Reset and verify all 144 historical simulated readings remain in SQLite
        self.client.post("/api/simulation/reset")
        hist = self.client.get("/api/simulation/history/1").get_json()
        self.assertEqual(hist["count"], 24)


if __name__ == "__main__":
    unittest.main(verbosity=2)
