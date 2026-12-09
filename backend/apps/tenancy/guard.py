"""Read only after the grace period (RG-25, ADR-0017).

Data stays readable and exportable; every other write of the company is refused with a
problem document (code ``read_only``, HTTP 402). Check-ins still reach the server so that
they are recorded as refused with the motive « Abonnement expiré » (EF-21).
"""

import json
from collections.abc import Callable

from django.http import HttpRequest, HttpResponse

from . import lifecycle

SAFE_METHODS = {"GET", "HEAD", "OPTIONS"}
#: Writes that stay open in read only: sign-in, check-ins (refused and recorded), kiosk
#: heartbeat, exports, reading notifications.
ALLOWED_PREFIXES = (
    "/api/v1/auth/",
    "/api/v1/mobile/checkins/",
    "/api/v1/kiosk/checkins/",
    "/api/v1/kiosk/heartbeat/",
    "/api/v1/reports/",
    "/api/v1/notifications/",
)


class SubscriptionGuardMiddleware:
    def __init__(self, get_response: Callable[[HttpRequest], HttpResponse]) -> None:
        self.get_response = get_response

    def __call__(self, request: HttpRequest) -> HttpResponse:
        company = getattr(request, "company", None)
        if (
            company is not None
            and request.method not in SAFE_METHODS
            and not getattr(request, "platform_admin", False)
            and not request.path.startswith(ALLOWED_PREFIXES)
            and lifecycle.cached_state(company).read_only
        ):
            error = lifecycle.read_only_error()
            body = {
                "type": "https://pointqr.ci/problems/read-only",
                "title": "Lecture seule",
                "status": 402,
                "detail": str(error.detail),
                "code": "read_only",
            }
            return HttpResponse(
                json.dumps(body, ensure_ascii=False),
                status=402,
                content_type="application/problem+json",
            )
        return self.get_response(request)
