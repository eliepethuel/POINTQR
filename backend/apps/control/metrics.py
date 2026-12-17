"""Request metrics for the technical monitoring: per-minute counters kept one hour in the cache.

Cheap by design (a few cache increments per request): requests, 4xx, 5xx and the total time,
so the Control Center shows the request rate, error rate and mean response time without any
external monitoring service.
"""

import contextlib
import time
from collections.abc import Callable
from typing import Any

from django.core.cache import cache
from django.http import HttpRequest, HttpResponse

PREFIX = "pq:metrics"
KEEP_SECONDS = 3600 + 120


class MetricsMiddleware:
    def __init__(self, get_response: Callable[[HttpRequest], HttpResponse]) -> None:
        self.get_response = get_response

    def __call__(self, request: HttpRequest) -> HttpResponse:
        if not request.path.startswith("/api/"):
            return self.get_response(request)
        started = time.perf_counter()
        response = self.get_response(request)
        elapsed_ms = int((time.perf_counter() - started) * 1000)
        with contextlib.suppress(Exception):  # metrics never break a request
            _count(response.status_code, elapsed_ms)
        return response


def _count(status: int, elapsed_ms: int) -> None:
    minute = int(time.time() // 60)
    names = ["req", "ms"] + (["5xx"] if status >= 500 else ["4xx"] if status >= 400 else [])
    for name in names:
        key = f"{PREFIX}:{name}:{minute}"
        value = elapsed_ms if name == "ms" else 1
        if cache.add(key, value, KEEP_SECONDS):
            continue
        try:
            cache.incr(key, value)
        except ValueError:  # expired between add and incr
            cache.set(key, value, KEEP_SECONDS)


def _read(keys: list[str]) -> dict[str, Any]:
    """All the counters at once; key by key if the cache server refuses the batch (Garnet)."""
    try:
        return {k: int(v) for k, v in cache.get_many(keys).items()}
    except Exception:
        values: dict[str, Any] = {}
        for key in keys:
            with contextlib.suppress(Exception):
                value = cache.get(key)
                if value is not None:
                    values[key] = int(value)
        return values


def last_hour() -> dict[str, Any]:
    """Per-minute series of the last 60 minutes and their totals."""
    now = int(time.time() // 60)
    minutes = list(range(now - 59, now + 1))
    keys = [f"{PREFIX}:{n}:{m}" for m in minutes for n in ("req", "ms", "4xx", "5xx")]
    values = _read(keys)
    series = []
    for m in minutes:
        req = int(values.get(f"{PREFIX}:req:{m}", 0))
        ms = int(values.get(f"{PREFIX}:ms:{m}", 0))
        series.append(
            {
                "minute": m * 60,
                "requests": req,
                "errors_4xx": int(values.get(f"{PREFIX}:4xx:{m}", 0)),
                "errors_5xx": int(values.get(f"{PREFIX}:5xx:{m}", 0)),
                "mean_ms": round(ms / req) if req else 0,
            }
        )
    total = sum(s["requests"] for s in series)
    total_ms = sum(s["mean_ms"] * s["requests"] for s in series)
    return {
        "requests": total,
        "requests_per_minute": round(total / 60, 1),
        "errors_4xx": sum(s["errors_4xx"] for s in series),
        "errors_5xx": sum(s["errors_5xx"] for s in series),
        "mean_ms": round(total_ms / total) if total else 0,
        "series": series,
    }
