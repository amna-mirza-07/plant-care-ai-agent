from datetime import datetime, timezone


class ValidationError(Exception):
    """Raised when request payload validation fails."""

    def __init__(self, message: str, status_code: int = 400):
        super().__init__(message)
        self.message = message
        self.status_code = status_code


def require_json_dict(payload) -> dict:
    if not isinstance(payload, dict):
        raise ValidationError("Request body must be a valid JSON object.")
    return payload


def parse_float_in_range(
    value,
    field_name: str,
    minimum: float | None = None,
    maximum: float | None = None,
    allow_none: bool = False,
) -> float | None:
    if value is None:
        if allow_none:
            return None
        raise ValidationError(f"Field '{field_name}' is required.")
    if isinstance(value, bool):
        raise ValidationError(f"Field '{field_name}' must be a valid number.")
    try:
        parsed = float(value)
    except (TypeError, ValueError) as exc:
        raise ValidationError(f"Field '{field_name}' must be a valid number.") from exc

    if minimum is not None and parsed < minimum:
        raise ValidationError(
            f"Field '{field_name}' must be between {minimum} and {maximum}."
            if maximum is not None
            else f"Field '{field_name}' must be >= {minimum}."
        )
    if maximum is not None and parsed > maximum:
        raise ValidationError(
            f"Field '{field_name}' must be between {minimum} and {maximum}."
            if minimum is not None
            else f"Field '{field_name}' must be <= {maximum}."
        )
    return round(parsed, 2)


def parse_int_in_range(
    value,
    field_name: str,
    minimum: int | None = None,
    maximum: int | None = None,
    allow_none: bool = False,
) -> int | None:
    if value is None:
        if allow_none:
            return None
        raise ValidationError(f"Field '{field_name}' is required.")
    if isinstance(value, bool):
        raise ValidationError(f"Field '{field_name}' must be a valid integer.")
    try:
        parsed = int(value)
    except (TypeError, ValueError) as exc:
        raise ValidationError(f"Field '{field_name}' must be a valid integer.") from exc

    if minimum is not None and parsed < minimum:
        raise ValidationError(f"Field '{field_name}' must be >= {minimum}.")
    if maximum is not None and parsed > maximum:
        raise ValidationError(f"Field '{field_name}' must be <= {maximum}.")
    return parsed


def parse_non_empty_string(value, field_name: str, max_len: int = 120) -> str:
    if not isinstance(value, str) or not value.strip():
        raise ValidationError(f"Field '{field_name}' must be a non-empty string.")
    cleaned = value.strip()
    if len(cleaned) > max_len:
        raise ValidationError(f"Field '{field_name}' exceeds {max_len} characters.")
    return cleaned


def parse_iso_datetime(value, field_name: str) -> datetime | None:
    if value is None or value == "":
        return None
    if not isinstance(value, str):
        raise ValidationError(f"Field '{field_name}' must be an ISO-8601 datetime string.")
    try:
        dt = datetime.fromisoformat(value.replace("Z", "+00:00"))
    except ValueError as exc:
        raise ValidationError(f"Field '{field_name}' is not a valid ISO-8601 datetime.") from exc
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    return dt


def derive_plant_status(moisture: float, target_min: float, target_max: float) -> str:
    if moisture < target_min - 8:
        return "Needs Water"
    if moisture < target_min or moisture > target_max:
        return "Attention"
    return "Healthy"
