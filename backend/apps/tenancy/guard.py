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
    "/api/v1/billing/",  # an expired company must be able to pay (EF-61)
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


#: The only write a support token may make: closing itself.
SUPPORT_END_PATH = "/api/v1/auth/support/end/"


def _problem(status: int, code: str, title: str, detail: str) -> HttpResponse:
    body = {
        "type": f"https://pointqr.ci/problems/{code.replace('_', '-')}",
        "title": title,
        "status": status,
        "detail": detail,
        "code": code,
    }
    return HttpResponse(
        json.dumps(body, ensure_ascii=False), status=status, content_type="application/problem+json"
    )


class SupportAccessMiddleware:
    """EF-48 / R20: a support token reads only, and stops working as soon as the access ends."""

    def __init__(self, get_response: Callable[[HttpRequest], HttpResponse]) -> None:
        self.get_response = get_response

    def __call__(self, request: HttpRequest) -> HttpResponse:
        from .resolver import _token_claims
        from .support import is_active

        claims = _token_claims(request) if request.META.get("HTTP_AUTHORIZATION") else None
        access_id = (claims or {}).get("support_access")
        if access_id:
            if not is_active(str(access_id)):
                return _problem(
                    401,
                    "support_access_ended",
                    "Accès d'assistance terminé",
                    "L'accès d'assistance est terminé ou a expiré.",
                )
            if request.method not in SAFE_METHODS and request.path != SUPPORT_END_PATH:
                return _problem(
                    403,
                    "support_read_only",
                    "Lecture seule",
                    "Un accès d'assistance ne permet aucune modification.",
                )
        return self.get_response(request)
