from __future__ import annotations

import logging
import httpx

from app.config import settings

logger = logging.getLogger("cafescape.ai.llm")


async def generate_grounded_text(system_instruction: str, user_payload: str, timeout_s: float = 8.0) -> str | None:
    """
    Calls the configured server-side LLM API strictly using process env credentials.
    Returns None on missing API key or any upstream error so callers fall back gracefully.
    Never pass customer PII (emails, phone numbers, raw IDs) inside user_payload.
    """
    if not settings.is_llm_configured:
        return None

    url = f"https://generativelanguage.googleapis.com/v1beta/models/{settings.gemini_model}:generateContent"
    headers = {
        "Content-Type": "application/json",
        "x-goog-api-key": settings.gemini_api_key,
    }
    body = {
        "system_instruction": {"parts": [{"text": system_instruction}]},
        "contents": [{"role": "user", "parts": [{"text": user_payload}]}],
        "generationConfig": {"temperature": 0.2, "maxOutputTokens": 450},
    }

    try:
        async with httpx.AsyncClient(timeout=timeout_s) as client:
            resp = await client.post(url, headers=headers, json=body)
            resp.raise_for_status()
            data = resp.json()
            candidates = data.get("candidates") or []
            if not candidates:
                return None
            parts = candidates[0].get("content", {}).get("parts") or []
            text = "".join(str(p.get("text", "")) for p in parts).strip()
            return text or None
    except Exception as exc:
        logger.warning("LLM call unavailable; using deterministic fallback (%s)", type(exc).__name__)
        return None
