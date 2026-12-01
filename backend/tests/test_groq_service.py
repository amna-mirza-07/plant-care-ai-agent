import sys
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import MagicMock

import groq
import httpx

BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from services.groq_service import GroqService, GroqServiceError  # noqa: E402


def _make_httpx_response(status_code: int) -> httpx.Response:
    req = httpx.Request("POST", "https://api.groq.com/openai/v1/chat/completions")
    return httpx.Response(status_code=status_code, request=req)


class TestGroqService(unittest.TestCase):
    def _mock_client_returning(self, content: str):
        completion = SimpleNamespace(
            choices=[SimpleNamespace(message=SimpleNamespace(content=content))]
        )
        client = MagicMock()
        client.chat.completions.create.return_value = completion
        return client

    def test_01_successful_mocked_json_and_think_tag_stripping(self):
        raw_content = (
            "<think>Internal reasoning about moisture.</think>\n"
            "```json\n"
            '{"answer": "Plant is healthy.", "recommendations": ["Monitor soil"]}\n'
            "```"
        )
        mock_client = self._mock_client_returning(raw_content)
        service = GroqService(
            api_key="gsk_test_fake_secret_value_12345",
            model="qwen/qwen3.8-27b",
            temperature=0.25,
            max_tokens=500,
            timeout=15.0,
            client_factory=lambda **_kw: mock_client,
        )

        result = service.generate_json(
            messages=[{"role": "user", "content": "Status?"}],
            required_keys=("answer", "recommendations"),
        )
        self.assertEqual(result["answer"], "Plant is healthy.")
        self.assertEqual(result["recommendations"], ["Monitor soil"])
        mock_client.chat.completions.create.assert_called_once()
        call_kwargs = mock_client.chat.completions.create.call_args.kwargs
        self.assertEqual(call_kwargs["model"], "qwen/qwen3.8-27b")
        self.assertEqual(call_kwargs["temperature"], 0.25)
        self.assertEqual(call_kwargs["max_tokens"], 500)

    def test_02_missing_api_key_raises_safe_error(self):
        service = GroqService(api_key="", model="qwen/qwen3.8-27b")
        self.assertFalse(service.is_configured())
        with self.assertRaises(GroqServiceError) as ctx:
            service.generate_json([{"role": "user", "content": "Hello"}])
        self.assertEqual(ctx.exception.code, "missing_api_key")
        self.assertEqual(ctx.exception.status_code, 503)

    def test_03_unsupported_model_does_not_switch_models(self):
        mock_client = MagicMock()
        mock_client.chat.completions.create.side_effect = groq.NotFoundError(
            "Model not found",
            response=_make_httpx_response(404),
            body={"error": {"message": "model_not_found"}},
        )
        service = GroqService(
            api_key="gsk_test_fake_secret",
            model="invalid/model-name",
            client_factory=lambda **_kw: mock_client,
        )
        with self.assertRaises(GroqServiceError) as ctx:
            service.generate_json([{"role": "user", "content": "Hi"}])
        self.assertEqual(ctx.exception.code, "model_error")
        self.assertEqual(mock_client.chat.completions.create.call_count, 1)
        self.assertEqual(
            mock_client.chat.completions.create.call_args.kwargs["model"],
            "invalid/model-name",
        )

    def test_04_timeout_error_handled_safely(self):
        mock_client = MagicMock()
        req = httpx.Request("POST", "https://api.groq.com/openai/v1/chat/completions")
        mock_client.chat.completions.create.side_effect = groq.APITimeoutError(request=req)

        service = GroqService(
            api_key="gsk_test_fake_secret",
            model="qwen/qwen3.8-27b",
            client_factory=lambda **_kw: mock_client,
        )
        with self.assertRaises(GroqServiceError) as ctx:
            service.generate_json([{"role": "user", "content": "Hi"}])
        self.assertEqual(ctx.exception.code, "timeout")
        self.assertEqual(ctx.exception.status_code, 504)

    def test_05_rate_limit_error_handled_safely(self):
        mock_client = MagicMock()
        mock_client.chat.completions.create.side_effect = groq.RateLimitError(
            "Rate limit reached",
            response=_make_httpx_response(429),
            body=None,
        )
        service = GroqService(
            api_key="gsk_test_fake_secret",
            model="qwen/qwen3.8-27b",
            client_factory=lambda **_kw: mock_client,
        )
        with self.assertRaises(GroqServiceError) as ctx:
            service.generate_json([{"role": "user", "content": "Hi"}])
        self.assertEqual(ctx.exception.code, "rate_limit")
        self.assertEqual(ctx.exception.status_code, 429)

    def test_06_malformed_json_and_missing_keys_rejected(self):
        bad_client = self._mock_client_returning("Sure! Here is plain text without JSON.")
        service = GroqService(
            api_key="gsk_test_fake_secret",
            model="qwen/qwen3.8-27b",
            client_factory=lambda **_kw: bad_client,
        )
        with self.assertRaises(GroqServiceError) as ctx:
            service.generate_json(
                [{"role": "user", "content": "Hi"}],
                required_keys=("answer", "recommendations"),
            )
        self.assertEqual(ctx.exception.code, "malformed_json")

        incomplete_client = self._mock_client_returning('{"answer": "Only answer"}')
        service2 = GroqService(
            api_key="gsk_test_fake_secret",
            model="qwen/qwen3.8-27b",
            client_factory=lambda **_kw: incomplete_client,
        )
        with self.assertRaises(GroqServiceError) as ctx2:
            service2.generate_json(
                [{"role": "user", "content": "Hi"}],
                required_keys=("answer", "recommendations"),
            )
        self.assertEqual(ctx2.exception.code, "malformed_json")

    def test_07_secret_protection_in_health_and_errors(self):
        secret_token = "gsk_super_secret_should_never_appear_123"
        mock_client = MagicMock()
        mock_client.chat.completions.create.side_effect = groq.AuthenticationError(
            f"Invalid key {secret_token}",
            response=_make_httpx_response(401),
            body=None,
        )
        service = GroqService(
            api_key=secret_token,
            model="qwen/qwen3.8-27b",
            client_factory=lambda **_kw: mock_client,
        )
        health = service.get_health_status()
        self.assertTrue(health["configured"])
        self.assertNotIn(secret_token, str(health))

        with self.assertRaises(GroqServiceError) as ctx:
            service.generate_json([{"role": "user", "content": "Hi"}])
        self.assertNotIn(secret_token, ctx.exception.message)


if __name__ == "__main__":
    unittest.main(verbosity=2)
