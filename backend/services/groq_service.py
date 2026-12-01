import json
import os
import re
from pathlib import Path
from typing import Any

import groq
from dotenv import load_dotenv

BASE_DIR = Path(__file__).resolve().parents[1]
load_dotenv(BASE_DIR / ".env")


class GroqServiceError(Exception):
    """Safe, sanitized error raised when Groq calls fail or return invalid output."""

    def __init__(self, message: str, code: str = "groq_error", status_code: int = 502):
        super().__init__(message)
        self.message = message
        self.code = code
        self.status_code = status_code


class GroqService:
    """Wrapper around Groq chat completions with strict JSON validation and safe error handling."""

    def __init__(
        self,
        api_key: str | None = None,
        model: str | None = None,
        temperature: float = 0.3,
        max_tokens: int = 800,
        timeout: float = 20.0,
        client_factory=None,
    ):
        self._api_key = (
            os.getenv("GROQ_API_KEY", "").strip()
            if api_key is None
            else str(api_key).strip()
        )
        self.model = (
            os.getenv("GROQ_MODEL", "qwen/qwen3.8-27b").strip()
            if model is None
            else str(model).strip()
        )
        self.temperature = float(temperature)
        self.max_tokens = int(max_tokens)
        self.timeout = float(timeout)
        self._client_factory = client_factory or groq.Groq

    def is_configured(self) -> bool:
        return bool(self._api_key and self.model)

    def get_health_status(self) -> dict[str, Any]:
        """Report AI availability without ever exposing API keys or secrets."""
        configured = self.is_configured()
        return {
            "provider": "groq",
            "model": self.model or None,
            "configured": configured,
            "status": "ready" if configured else "fallback_only",
            "fallback_available": True,
        }

    def _build_client(self):
        if not self._api_key:
            raise GroqServiceError(
                "Groq API key is not configured.",
                code="missing_api_key",
                status_code=503,
            )
        if not self.model:
            raise GroqServiceError(
                "Groq model is not configured.",
                code="missing_model",
                status_code=503,
            )
        return self._client_factory(
            api_key=self._api_key,
            timeout=self.timeout,
            max_retries=1,
        )

    @staticmethod
    def extract_json_object(
        raw_text: str, required_keys: tuple[str, ...] = ()
    ) -> dict[str, Any]:
        """Strip reasoning tags/markdown fences and validate a JSON object response."""
        if not isinstance(raw_text, str) or not raw_text.strip():
            raise GroqServiceError(
                "AI provider returned an empty response.",
                code="malformed_json",
                status_code=502,
            )

        cleaned = re.sub(
            r"<think>.*?</think>", "", raw_text, flags=re.DOTALL | re.IGNORECASE
        ).strip()

        fence_match = re.search(
            r"```(?:json)?\s*(\{.*?\})\s*```", cleaned, flags=re.DOTALL | re.IGNORECASE
        )
        if fence_match:
            cleaned = fence_match.group(1).strip()
        elif not cleaned.startswith("{"):
            brace_match = re.search(r"\{.*\}", cleaned, flags=re.DOTALL)
            if brace_match:
                cleaned = brace_match.group(0).strip()

        try:
            parsed = json.loads(cleaned)
        except (json.JSONDecodeError, TypeError) as exc:
            raise GroqServiceError(
                "AI provider returned malformed JSON.",
                code="malformed_json",
                status_code=502,
            ) from exc

        if not isinstance(parsed, dict):
            raise GroqServiceError(
                "AI provider response must be a JSON object.",
                code="malformed_json",
                status_code=502,
            )

        missing = [k for k in required_keys if k not in parsed]
        if missing:
            raise GroqServiceError(
                f"AI provider JSON missing required fields: {', '.join(missing)}.",
                code="malformed_json",
                status_code=502,
            )

        return parsed

    def generate_json(
        self,
        messages: list[dict[str, str]],
        required_keys: tuple[str, ...] = (),
        temperature: float | None = None,
        max_tokens: int | None = None,
    ) -> dict[str, Any]:
        """Call Groq with the exact configured model (never silently switching models)."""
        client = self._build_client()
        temp = self.temperature if temperature is None else float(temperature)
        tokens = self.max_tokens if max_tokens is None else int(max_tokens)

        try:
            response = client.chat.completions.create(
                model=self.model,
                messages=messages,
                temperature=temp,
                max_tokens=tokens,
            )
        except groq.AuthenticationError as exc:
            raise GroqServiceError(
                "AI provider authentication failed.",
                code="auth_error",
                status_code=502,
            ) from exc
        except groq.PermissionDeniedError as exc:
            raise GroqServiceError(
                "AI provider denied access to configured model.",
                code="permission_denied",
                status_code=502,
            ) from exc
        except groq.RateLimitError as exc:
            raise GroqServiceError(
                "AI provider rate limit exceeded.",
                code="rate_limit",
                status_code=429,
            ) from exc
        except groq.APITimeoutError as exc:
            raise GroqServiceError(
                "AI provider request timed out.",
                code="timeout",
                status_code=504,
            ) from exc
        except (groq.NotFoundError, groq.BadRequestError) as exc:
            raise GroqServiceError(
                "Configured AI model or request was rejected by the provider.",
                code="model_error",
                status_code=400,
            ) from exc
        except (groq.APIConnectionError, groq.APIStatusError, groq.GroqError) as exc:
            raise GroqServiceError(
                "AI provider is temporarily unavailable.",
                code="provider_unavailable",
                status_code=503,
            ) from exc
        except Exception as exc:
            raise GroqServiceError(
                "Unexpected error while communicating with AI provider.",
                code="provider_error",
                status_code=502,
            ) from exc

        try:
            content = response.choices[0].message.content
        except (AttributeError, IndexError, TypeError) as exc:
            raise GroqServiceError(
                "AI provider returned an unexpected response structure.",
                code="malformed_json",
                status_code=502,
            ) from exc

        return self.extract_json_object(content, required_keys=required_keys)
