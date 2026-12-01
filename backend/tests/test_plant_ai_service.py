import os
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app import create_app  # noqa: E402
from database import db  # noqa: E402
from models import AgentMemory, CareAction, Plant, SensorReading  # noqa: E402
from services.groq_service import GroqService, GroqServiceError  # noqa: E402
from services.plant_ai_service import PlantAIService  # noqa: E402


class TestPlantAIServiceAndEndpoints(unittest.TestCase):
    def setUp(self):
        self.tmp_dir = tempfile.TemporaryDirectory()
        self.db_path = Path(self.tmp_dir.name) / "test_plant_ai.db"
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

    def test_01_ai_health_endpoint_hides_secrets(self):
        res = self.client.get("/api/ai/health")
        self.assertEqual(res.status_code, 200)
        data = res.get_json()
        self.assertTrue(data["success"])
        self.assertEqual(data["provider"], "groq")
        self.assertTrue(data["fallback_available"])
        self.assertIn("configured", data)
        self.assertIn("model", data)

        serialized = str(data)
        groq_key = os.getenv("GROQ_API_KEY", "")
        secret_key = os.getenv("SECRET_KEY", "")
        if groq_key:
            self.assertNotIn(groq_key, serialized)
        if secret_key:
            self.assertNotIn(secret_key, serialized)

    def test_02_plant_context_and_mocked_groq_analyze(self):
        # Record a real agent decision first so context includes stored agent output
        self.client.post("/api/agents/model-based/analyze/2", json={})

        with patch.object(
            GroqService,
            "generate_json",
            return_value={
                "answer": "Fiddle Leaf Fig is at 34.0% moisture, below its 45–65% target.",
                "recommendations": [
                    "Water Fiddle Leaf Fig promptly to restore 45–65% moisture.",
                    "Monitor Sunroom afternoon temperature.",
                ],
            },
        ) as mock_gen:
            res = self.client.post(
                "/api/ai/plants/2/analyze",
                json={"question": "Why does it need water?"},
            )
            self.assertEqual(res.status_code, 200)
            data = res.get_json()
            mock_gen.assert_called_once()

            for key in (
                "answer",
                "plant_context",
                "recommendations",
                "agent_summary",
                "disclaimer",
            ):
                self.assertIn(key, data)

            self.assertEqual(data["mode"], "groq")
            self.assertEqual(data["plant_context"]["plant"]["name"], "Fiddle Leaf Fig")
            self.assertEqual(data["plant_context"]["plant"]["moisture"], 34.0)
            self.assertEqual(
                data["agent_summary"]["simple_reflex"]["action"], "water"
            )
            self.assertEqual(
                data["agent_summary"]["model_based"]["action"], "water"
            )

    def test_03_explain_decision_preserves_agent_integrity(self):
        # Record stored decisions for plant 2 (Fiddle Leaf Fig)
        self.client.post("/api/agents/simple-reflex/analyze/2", json={})
        self.client.post("/api/agents/model-based/analyze/2", json={})

        with self.app.app_context():
            plants_before = Plant.query.count()
            readings_before = SensorReading.query.count()
            actions_before = CareAction.query.count()
            memories_before = AgentMemory.query.count()
            moisture_before = db.session.get(Plant, 2).moisture

        with patch.object(
            GroqService,
            "generate_json",
            side_effect=GroqServiceError("Rate limited", code="rate_limit", status_code=429),
        ):
            res = self.client.post(
                "/api/ai/plants/2/explain-decision",
                json={"agent_type": "model_based"},
            )
            self.assertEqual(res.status_code, 200)
            data = res.get_json()
            self.assertEqual(data["mode"], "fallback")
            self.assertEqual(data["fallback_reason"], "rate_limit")
            self.assertIn("Fiddle Leaf Fig", data["answer"])
            self.assertIn("model_based", data["agent_summary"])
            self.assertEqual(data["agent_summary"]["model_based"]["action"], "water")

        # Verify AI explanation did NOT modify DB, water plant, or override decisions
        with self.app.app_context():
            self.assertEqual(Plant.query.count(), plants_before)
            self.assertEqual(SensorReading.query.count(), readings_before)
            self.assertEqual(CareAction.query.count(), actions_before)
            self.assertEqual(AgentMemory.query.count(), memories_before)
            self.assertEqual(db.session.get(Plant, 2).moisture, moisture_before)

    def test_04_deterministic_fallback_when_groq_unavailable(self):
        with self.app.app_context():
            no_key_groq = GroqService(api_key="", model="qwen/qwen3.8-27b")
            ai_service = PlantAIService(groq_service=no_key_groq)

            analysis = ai_service.analyze_plant(1)
            self.assertEqual(analysis["mode"], "fallback")
            self.assertEqual(analysis["fallback_reason"], "missing_api_key")
            self.assertIn("Monstera Deliciosa", analysis["answer"])
            self.assertGreaterEqual(len(analysis["recommendations"]), 1)

            chat_res = ai_service.chat("Which plants need attention?")
            self.assertEqual(chat_res["mode"], "fallback")
            self.assertEqual(chat_res["plant_context"]["scope"], "greenhouse")
            self.assertIn("Fiddle Leaf Fig", chat_res["answer"])

    def test_05_chat_endpoint_with_history_and_plant_context(self):
        with patch.object(
            GroqService,
            "generate_json",
            return_value={
                "answer": "Monstera Deliciosa is Healthy at 68.0% moisture.",
                "recommendations": ["Maintain current watering cadence."],
            },
        ):
            res = self.client.post(
                "/api/ai/chat",
                json={
                    "plant_id": 1,
                    "message": "Should I water Monstera today?",
                    "history": [
                        {"role": "user", "content": "How are my plants?"},
                        {"role": "assistant", "content": "Most are healthy."},
                    ],
                },
            )
            self.assertEqual(res.status_code, 200)
            data = res.get_json()
            self.assertEqual(data["mode"], "groq")
            self.assertEqual(data["plant_context"]["scope"], "plant")
            self.assertEqual(data["plant_context"]["plant"]["id"], 1)

    def test_06_chat_validation_limits_and_404(self):
        # Empty message
        self.assertEqual(
            self.client.post("/api/ai/chat", json={"message": "   "}).status_code,
            400,
        )
        # Overly long message
        self.assertEqual(
            self.client.post("/api/ai/chat", json={"message": "a" * 1001}).status_code,
            400,
        )
        # Too many history items
        too_much_history = [
            {"role": "user", "content": "hi"} for _ in range(11)
        ]
        self.assertEqual(
            self.client.post(
                "/api/ai/chat",
                json={"message": "Hello", "history": too_much_history},
            ).status_code,
            400,
        )
        # Unknown plant_id
        self.assertEqual(
            self.client.post(
                "/api/ai/chat",
                json={"message": "Status?", "plant_id": 99999},
            ).status_code,
            404,
        )
        self.assertEqual(
            self.client.post("/api/ai/plants/99999/analyze", json={}).status_code,
            404,
        )
        self.assertEqual(
            self.client.post(
                "/api/ai/plants/99999/explain-decision", json={}
            ).status_code,
            404,
        )


if __name__ == "__main__":
    unittest.main(verbosity=2)
