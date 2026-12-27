from __future__ import annotations

import math
import threading
import time
from datetime import datetime, timezone
from zoneinfo import ZoneInfo
import numpy as np
from sklearn.ensemble import RandomForestClassifier

from app.config import settings
from app.schemas import CrowdEstimationResponse

IST = ZoneInfo("Asia/Kolkata")
DISCLAIMER = "Historical estimate derived from past timestamped observations (IST) — NOT a live crowd measurement."
MODEL_CACHE_TTL_S = 900.0
_model_cache: dict[str, tuple[float, int, RandomForestClassifier, RandomForestClassifier]] = {}
_cache_lock = threading.Lock()


def _cyclical_features(day_of_week: int, hour: int) -> list[float]:
    dow_angle = 2.0 * math.pi * day_of_week / 7.0
    hour_angle = 2.0 * math.pi * hour / 24.0
    is_weekend = 1.0 if day_of_week >= 5 else 0.0
    return [
        math.sin(dow_angle),
        math.cos(dow_angle),
        math.sin(hour_angle),
        math.cos(hour_angle),
        is_weekend,
    ]


def _parse_obs_time(raw: str | datetime) -> datetime | None:
    if isinstance(raw, datetime):
        dt = raw
    else:
        try:
            dt = datetime.fromisoformat(str(raw).replace("Z", "+00:00"))
        except ValueError:
            return None
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(IST)


def estimate_crowd(
    cafe_id: str,
    observations: list[dict],
    target_day_of_week: int,
    target_hour: int,
    min_observations: int | None = None,
) -> CrowdEstimationResponse:
    """
    Historical crowd & noise estimation using scikit-learn RandomForestClassifier.
    Converts observation timestamps to Asia/Kolkata (IST), caches fitted models briefly,
    and STRICTLY refuses predictions when fewer than `min_observations` valid rows exist.
    """
    required = min_observations if min_observations is not None else settings.crowd_min_observations
    valid_rows: list[tuple[list[float], str, str]] = []

    for obs in observations:
        dt_ist = _parse_obs_time(obs.get("observed_at", ""))
        crowd = str(obs.get("crowd_level") or "")
        noise = str(obs.get("noise_level") or "")
        if not dt_ist or crowd not in {"quiet", "moderate", "busy", "packed"}:
            continue
        if noise not in {"silent", "low", "conversational", "loud"}:
            noise = "conversational"
        valid_rows.append((_cyclical_features(dt_ist.weekday(), dt_ist.hour), crowd, noise))

    obs_count = len(valid_rows)
    if obs_count < required:
        return CrowdEstimationResponse(
            cafe_id=cafe_id,
            status="insufficient_data",
            is_estimate=True,
            disclaimer=(
                f"Insufficient historical data ({obs_count}/{required} observations). "
                "Estimates are only generated once enough timestamped observations exist."
            ),
            observations_used=obs_count,
            minimum_required=required,
            target_day_of_week=target_day_of_week,
            target_hour=target_hour,
        )

    now = time.monotonic()
    crowd_clf: RandomForestClassifier | None = None
    noise_clf: RandomForestClassifier | None = None

    with _cache_lock:
        cached = _model_cache.get(cafe_id)
        if cached and cached[0] > now and cached[1] == obs_count:
            crowd_clf, noise_clf = cached[2], cached[3]

    if crowd_clf is None or noise_clf is None:
        X = np.array([r[0] for r in valid_rows], dtype=float)
        y_crowd = np.array([r[1] for r in valid_rows])
        y_noise = np.array([r[2] for r in valid_rows])

        crowd_clf = RandomForestClassifier(
            n_estimators=50,
            max_depth=4,
            min_samples_leaf=2,
            random_state=42,
        )
        crowd_clf.fit(X, y_crowd)

        noise_clf = RandomForestClassifier(
            n_estimators=50,
            max_depth=4,
            min_samples_leaf=2,
            random_state=42,
        )
        noise_clf.fit(X, y_noise)

        with _cache_lock:
            if len(_model_cache) > 500:
                _model_cache.clear()
            _model_cache[cafe_id] = (now + MODEL_CACHE_TTL_S, obs_count, crowd_clf, noise_clf)

    target_vec = np.array([_cyclical_features(target_day_of_week, target_hour)], dtype=float)
    crowd_pred = str(crowd_clf.predict(target_vec)[0])
    crowd_probs = crowd_clf.predict_proba(target_vec)[0]
    confidence = round(float(np.max(crowd_probs)), 3)
    noise_pred = str(noise_clf.predict(target_vec)[0])

    return CrowdEstimationResponse(
        cafe_id=cafe_id,
        status="estimated",
        is_estimate=True,
        disclaimer=DISCLAIMER,
        observations_used=obs_count,
        minimum_required=required,
        target_day_of_week=target_day_of_week,
        target_hour=target_hour,
        estimated_crowd_level=crowd_pred,  # type: ignore[arg-type]
        estimated_noise_level=noise_pred,  # type: ignore[arg-type]
        confidence=confidence,
        model_used="RandomForestClassifier (scikit-learn cyclical IST day/hour features)",
    )
