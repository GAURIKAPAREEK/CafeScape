from __future__ import annotations

import os
import re
from dataclasses import dataclass, field
from dotenv import load_dotenv

load_dotenv()

_SAFE_MODEL_RE = re.compile(r"^[a-zA-Z0-9][a-zA-Z0-9._-]{0,63}$")


def _parse_int(raw: str | None, default: int, minimum: int = 1) -> int:
    try:
        value = int((raw or "").strip())
        return max(minimum, value)
    except ValueError:
        return default


def _parse_origins(raw: str) -> list[str]:
    origins = [o.strip() for o in raw.split(",") if o.strip() and o.strip() != "*"]
    return origins or ["http://localhost:3000"]


def _parse_model(raw: str | None, default: str = "gemini-2.0-flash") -> str:
    candidate = (raw or "").strip() or default
    return candidate if _SAFE_MODEL_RE.match(candidate) else default


@dataclass(frozen=True)
class Settings:
    supabase_url: str = os.getenv("SUPABASE_URL", "").strip()
    supabase_service_role_key: str = os.getenv("SUPABASE_SERVICE_ROLE_KEY", "").strip()
    gemini_api_key: str = os.getenv("GEMINI_API_KEY", "").strip()
    gemini_model: str = _parse_model(os.getenv("GEMINI_MODEL"))
    cors_allowed_origins: list[str] = field(
        default_factory=lambda: _parse_origins(os.getenv("CORS_ALLOWED_ORIGINS", "http://localhost:3000"))
    )
    ai_rate_limit_per_min: int = _parse_int(os.getenv("AI_RATE_LIMIT_PER_MIN"), default=30, minimum=1)
    crowd_min_observations: int = _parse_int(os.getenv("CROWD_MIN_OBSERVATIONS"), default=10, minimum=5)
    trust_proxy_headers: bool = os.getenv("TRUST_PROXY_HEADERS", "false").strip().lower() == "true"

    @property
    def is_supabase_configured(self) -> bool:
        return bool(self.supabase_url and self.supabase_service_role_key)

    @property
    def is_llm_configured(self) -> bool:
        return bool(self.gemini_api_key)


settings = Settings()
