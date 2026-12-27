from __future__ import annotations

import threading
import time
from collections import defaultdict, deque
from fastapi import HTTPException, Request, status

from app.config import settings


class SlidingWindowRateLimiter:
    """
    Thread-safe in-memory sliding-window rate limiter with bounded memory eviction.
    LIMITATION: State is process-local (single Uvicorn worker). When scaling to
    multiple workers or replicas, replace with a shared Redis-backed limiter.
    """

    def __init__(self, max_requests: int = 30, window_seconds: int = 60, max_keys: int = 5000) -> None:
        self.max_requests = max_requests
        self.window_seconds = window_seconds
        self.max_keys = max_keys
        self._buckets: dict[str, deque[float]] = defaultdict(deque)
        self._lock = threading.Lock()

    def _evict_expired(self, cutoff: float) -> None:
        stale_keys = [k for k, dq in self._buckets.items() if not dq or dq[-1] <= cutoff]
        for k in stale_keys:
            del self._buckets[k]
        # Hard cap to guarantee bounded memory under heavy IP churn
        if len(self._buckets) >= self.max_keys:
            oldest_key = min(self._buckets.items(), key=lambda item: item[1][-1] if item[1] else 0.0)[0]
            del self._buckets[oldest_key]

    def check(self, key: str) -> None:
        now = time.monotonic()
        cutoff = now - self.window_seconds
        with self._lock:
            if key not in self._buckets and len(self._buckets) >= self.max_keys:
                self._evict_expired(cutoff)
            dq = self._buckets[key]
            while dq and dq[0] <= cutoff:
                dq.popleft()
            if len(dq) >= self.max_requests:
                retry_after = max(1, int(self.window_seconds - (now - dq[0])))
                raise HTTPException(
                    status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                    detail="Rate limit exceeded. Please wait before trying again.",
                    headers={"Retry-After": str(retry_after)},
                )
            dq.append(now)

    def reset(self) -> None:
        with self._lock:
            self._buckets.clear()


rate_limiter = SlidingWindowRateLimiter(
    max_requests=settings.ai_rate_limit_per_min,
    window_seconds=60,
)


def enforce_rate_limit(request: Request, user_id: str | None = None) -> None:
    if user_id:
        key = f"user:{user_id}"
    else:
        # Only trust X-Forwarded-For when explicitly deployed behind a trusted reverse proxy
        if settings.trust_proxy_headers:
            forwarded = request.headers.get("x-forwarded-for", "").split(",")[0].strip()
            client_ip = forwarded or (request.client.host if request.client else "unknown")
        else:
            client_ip = request.client.host if request.client else "unknown"
        key = f"ip:{client_ip}"
    rate_limiter.check(key)
