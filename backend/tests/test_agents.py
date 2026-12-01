import sys
import tempfile
import unittest
from pathlib import Path

BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from agent import (  # noqa: E402
    DecisionEngine,
    ModelBasedReflexAgent,
    SimpleReflexAgent,
)
from agent.agent_memory import load_internal_state  # noqa: E402
from app import create_app  # noqa: E402
from database import db  # noqa: E402
from models import AgentMemory, CareAction, SensorReading  # noqa: E402


class TestPlantCareAgents(unittest.TestCase):
    def setUp(self):
        self.tmp_dir = tempfile.TemporaryDirectory()
        self.db_path = Path(self.tmp_dir.name) / "test_agents.db"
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

    def test_01_simple_reflex_watering_below_threshold(self):
        agent = SimpleReflexAgent()
        decision = agent.decide(
            {
                "moisture": 34.0,
                "target_moisture_min": 45.0,
                "target_moisture_max": 65.0,
                "temperature": 24.5,
                "light_level": 7.0,
            }
        )
        self.assertEqual(decision["action"], "water")
        self.assertEqual(decision["observed_moisture"], 34.0)
        self.assertEqual(decision["target_range"], [45.0, 65.0])
        self.assertEqual(decision["agent_type"], "simple_reflex")
        self.assertGreater(decision["confidence"], 0.8)

    def test_02_simple_reflex_no_watering_within_range(self):
        agent = SimpleReflexAgent()
        decision = agent.decide(
            {
                "moisture": 58.0,
                "target_moisture_min": 45.0,
                "target_moisture_max": 65.0,
                "temperature": 22.0,
                "light_level": 5.0,
            }
        )
        self.assertEqual(decision["action"], "maintain")
        self.assertEqual(decision["agent_type"], "simple_reflex")

    def test_03_simple_reflex_no_watering_above_range_and_invalid_input(self):
        agent = SimpleReflexAgent()
        above = agent.decide(
            {
                "moisture": 82.0,
                "target_moisture_min": 45.0,
                "target_moisture_max": 65.0,
            }
        )
        self.assertEqual(above["action"], "hold")

        invalid = agent.decide({"moisture": None, "target_moisture_min": 45.0})
        self.assertEqual(invalid["action"], "inspect")
        self.assertEqual(invalid["confidence"], 0.0)

    def test_04_model_based_internal_state_updates_and_trend_estimation(self):
        agent = ModelBasedReflexAgent(prediction_horizon=3)
        state = None

        # Step 1: insufficient history -> uses baseline safely
        d1, state = agent.decide(
            {
                "plant_id": 1,
                "moisture": 65.0,
                "target_moisture_min": 45.0,
                "target_moisture_max": 65.0,
                "temperature": 22.0,
                "light_level": 5.0,
                "recorded_at": "2026-01-01T07:00:00+00:00",
            },
            state,
        )
        self.assertEqual(d1["action"], "maintain")
        self.assertIn("Insufficient drying history", d1["reason"])
        self.assertEqual(len(state["moisture_history"]), 1)

        # Step 2: observed -6% drop -> estimated_loss_rate becomes 6.0
        d2, state = agent.decide(
            {
                "plant_id": 1,
                "moisture": 59.0,
                "target_moisture_min": 45.0,
                "target_moisture_max": 65.0,
                "temperature": 23.0,
                "light_level": 6.0,
                "rain_occurred": False,
                "recorded_at": "2026-01-01T08:00:00+00:00",
            },
            state,
        )
        self.assertEqual(d2["estimated_loss_rate"], 6.0)
        self.assertEqual(state["moisture_loss_rate"], 6.0)
        self.assertEqual(state["moisture_history"], [65.0, 59.0])

        # Step 3: rainfall (+20%) minus 5% loss -> 59 + 20 - 5 = 74% -> inferred loss = 5.0
        d3, state = agent.decide(
            {
                "plant_id": 1,
                "moisture": 74.0,
                "target_moisture_min": 45.0,
                "target_moisture_max": 65.0,
                "temperature": 21.0,
                "light_level": 4.0,
                "rain_occurred": True,
                "rain_gain": 20.0,
                "recorded_at": "2026-01-01T09:00:00+00:00",
            },
            state,
        )
        self.assertEqual(len(state["recent_rainfall_events"]), 1)
        self.assertEqual(d3["action"], "hold")
        self.assertEqual(d3["estimated_loss_rate"], 5.5)  # avg(6.0, 5.0)

    def test_05_model_based_preventive_watering_and_insufficient_history(self):
        agent = ModelBasedReflexAgent(prediction_horizon=3)
        state = None

        # Insufficient history + safe moisture -> maintain
        d1, state = agent.decide(
            {
                "plant_id": 2,
                "moisture": 60.0,
                "target_moisture_min": 45.0,
                "target_moisture_max": 65.0,
            },
            state,
        )
        self.assertEqual(d1["action"], "maintain")

        # Drying at 6%/hr down to 54% (still >= 45%, <= midpoint 55%), predicted 3h = 36% < 45%
        _, state = agent.decide(
            {
                "plant_id": 2,
                "moisture": 54.0,
                "target_moisture_min": 45.0,
                "target_moisture_max": 65.0,
            },
            state,
        )
        self.assertEqual(_["action"], "water")
        self.assertTrue(_["preventive"])
        self.assertLess(_["predicted_moisture"], 45.0)

        # Invalid observation preserves previous state safely
        bad_dec, kept_state = agent.decide({"plant_id": 2, "moisture": -10}, state)
        self.assertEqual(bad_dec["action"], "inspect")
        self.assertEqual(kept_state["current_moisture"], 54.0)

    def test_06_memory_persistence_and_independent_plant_states(self):
        # Analyze plant 1 (Monstera) twice via model-based endpoint
        r1 = self.client.post(
            "/api/agents/model-based/analyze/1",
            json={"moisture": 64.0, "temperature": 22.5, "light_level": 6.0},
        )
        self.assertEqual(r1.status_code, 200)
        r2 = self.client.post(
            "/api/agents/model-based/analyze/1",
            json={"moisture": 58.0, "temperature": 23.0, "light_level": 6.5},
        )
        self.assertEqual(r2.status_code, 200)
        self.assertEqual(r2.get_json()["decision"]["estimated_loss_rate"], 6.0)

        # Analyze plant 4 (Snake Plant) independently
        r_snake = self.client.post(
            "/api/agents/model-based/analyze/4",
            json={"moisture": 31.0, "temperature": 22.0, "light_level": 5.0},
        )
        self.assertEqual(r_snake.status_code, 200)

        with self.app.app_context():
            state_1 = load_internal_state(1, "model_based")
            state_4 = load_internal_state(4, "model_based")
            self.assertEqual(state_1["moisture_history"], [64.0, 58.0])
            self.assertEqual(state_4["moisture_history"], [31.0])

    def test_07_no_duplicate_watering_within_same_hour(self):
        engine = DecisionEngine()
        obs = {
            "plant_id": 2,
            "moisture": 32.0,
            "target_moisture_min": 45.0,
            "target_moisture_max": 65.0,
        }
        first, _ = engine.evaluate_observation(
            "simple_reflex", obs, simulation_id="sim-dup", hour_step=3
        )
        second, _ = engine.evaluate_observation(
            "simple_reflex", obs, simulation_id="sim-dup", hour_step=3
        )
        self.assertEqual(first["action"], "water")
        self.assertFalse(first["duplicate_watering_prevented"])
        self.assertEqual(second["action"], "maintain")
        self.assertTrue(second["duplicate_watering_prevented"])

    def test_08_fair_comparison_api_and_persistence(self):
        with self.app.app_context():
            real_before = SensorReading.query.filter_by(source="real").count()

        comp_res = self.client.post(
            "/api/agents/compare",
            json={
                "duration_hours": 24,
                "initial_moisture": 60.0,
                "seed": 1,
                "prediction_horizon": 3,
            },
        )
        self.assertEqual(comp_res.status_code, 200)
        data = comp_res.get_json()
        eval_id = data["evaluation_id"]

        # Verify environmental sequence is identical across both agent timelines
        s_timeline = data["timelines"]["simple_reflex"]
        m_timeline = data["timelines"]["model_based"]
        self.assertEqual(len(s_timeline), 6 * 24)
        self.assertEqual(len(m_timeline), 6 * 24)
        self.assertEqual(
            [(t["hour"], t["plant_id"], t["rain_occurred"]) for t in s_timeline],
            [(t["hour"], t["plant_id"], t["rain_occurred"]) for t in m_timeline],
        )

        # Verify independent outcomes and all required comparison metrics
        for key in (
            "watering_actions",
            "average_soil_moisture",
            "hours_below_target",
            "critical_low_moisture_events",
            "preventive_watering_actions",
            "unnecessary_watering_actions",
            "final_moisture",
            "overall_score",
        ):
            self.assertIn(key, data["simple_reflex"])
            self.assertIn(key, data["model_based"])

        self.assertEqual(data["simple_reflex"]["preventive_watering_actions"], 0)
        self.assertIn(data["winner"], ("simple_reflex", "model_based", "tie"))

        # Retrieve evaluation by ID
        eval_res = self.client.get(f"/api/agents/evaluation/{eval_id}")
        self.assertEqual(eval_res.status_code, 200)
        self.assertEqual(eval_res.get_json()["evaluation_id"], eval_id)

        # Retrieve decisions and memory filtered by agent/plant
        dec_res = self.client.get("/api/agents/decisions/1")
        self.assertEqual(dec_res.status_code, 200)
        self.assertGreaterEqual(dec_res.get_json()["count"], 48)

        mem_res = self.client.get("/api/agents/memory/1")
        self.assertEqual(mem_res.status_code, 200)
        self.assertGreaterEqual(mem_res.get_json()["count"], 48)

        # Distinguish simple_reflex vs model_based records and preserve Sprint 2/3 real readings
        with self.app.app_context():
            real_after = SensorReading.query.filter_by(source="real").count()
            self.assertEqual(real_before, real_after)
            sr_actions = CareAction.query.filter_by(source="agent_simple_reflex").count()
            mb_actions = CareAction.query.filter_by(source="agent_model_based").count()
            self.assertEqual(sr_actions, data["simple_reflex"]["watering_actions"])
            self.assertEqual(mb_actions, data["model_based"]["watering_actions"])
            self.assertGreater(
                AgentMemory.query.filter_by(memory_type="simple_reflex_decision").count(),
                0,
            )
            self.assertGreater(
                AgentMemory.query.filter_by(memory_type="model_based_decision").count(),
                0,
            )

    def test_09_api_validation_and_404_errors(self):
        self.assertEqual(
            self.client.post("/api/agents/simple-reflex/analyze/99999", json={}).status_code,
            404,
        )
        self.assertEqual(
            self.client.post("/api/agents/model-based/analyze/99999", json={}).status_code,
            404,
        )
        self.assertEqual(
            self.client.get("/api/agents/decisions/99999").status_code,
            404,
        )
        self.assertEqual(
            self.client.get("/api/agents/memory/99999").status_code,
            404,
        )
        self.assertEqual(
            self.client.get("/api/agents/evaluation/eval-does-not-exist").status_code,
            404,
        )
        self.assertEqual(
            self.client.get("/api/agents/decisions/1?agent_type=invalid").status_code,
            400,
        )


if __name__ == "__main__":
    unittest.main(verbosity=2)
