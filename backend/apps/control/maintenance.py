"""Controlled maintenance: the companies keep reading, signing in and checking in, but their
other changes are paused with a clear message. The PointQR team is never blocked."""

import json
from collections.abc import Callable

from django.http import HttpRequest, HttpResponse

ALWAYS_OPEN = (
    "/api/v1/auth/",
    "/api/v1/checkins/",
    "/api/v1/kiosk/",
    "/api/v1/billing/webhook",
    "/api/v1/health",
    "/api/v1/platform/",
    "/api/v1/notifications/",
)
MUTATING = {"POST", "PUT", "PATCH", "DELETE"}


class MaintenanceMiddleware:
    def __init__(self, get_response: Callable[[HttpRequest], HttpResponse]) -> None:
        self.get_response = get_response

    def __call__(self, request: HttpRequest) -> HttpResponse:
        if (
            request.method in MUTATING
            and request.path.startswith("/api/")
            and not request.path.startswith(ALWAYS_OPEN)
        ):
            from .services import platform_settings

            try:
                conf = platform_settings()
            except Exception:  # pragma: no cover - never block because of the settings
                conf = None
            if conf is not None and conf.maintenance_mode:
                detail = conf.maintenance_message or (
                    "PointQR est en maintenance : les modifications reprendront dans quelques "
                    "instants. Les pointages continuent."
                )
                body = {
                    "type": "about:blank",
                    "title": "Maintenance en cours",
                    "status": 503,
                    "detail": detail,
                    "code": "maintenance",
                }
                return HttpResponse(
                    json.dumps(body), status=503, content_type="application/problem+json"
                )
        return self.get_response(request)
