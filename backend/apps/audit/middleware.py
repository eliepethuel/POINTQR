"""Activity log (traceability): every change made through the API leaves a trace.

Services write precise entries (``record``) for business actions. This middleware completes
them: a modifying request (POST, PUT, PATCH, DELETE) that wrote no entry of its own is logged
as ``api.<verb>`` with its path and result; a refused one (401/403) as ``api.denied``; and the
PointQR team's sensitive reads (a company record, the accounts, an invoice, the audit trail)
as ``platform.viewed``. Machine traffic (token refresh, kiosks, check-ins, heartbeats) is left
out: check-ins have their own table.
"""

import re
from collections.abc import Callable
from typing import Any

from django.db import transaction
from django.http import HttpRequest, HttpResponse

from .services import record, recorded_in_request

MUTATING = {"POST", "PUT", "PATCH", "DELETE"}
SKIPPED = re.compile(
    r"^/api/v1/(auth/(refresh|login|logout|mfa)|kiosk/|checkins/(scan|batch)|notifications/"
    r"|billing/webhook|contact/|signup/|health)"
)
TEAM_READS = re.compile(
    r"^/api/v1/platform/(companies/[0-9a-f-]{36}/overview|users|invoices/[0-9a-f-]{36}/pdf"
    r"|audit)/?"
)
VERBS = {"POST": "create", "PUT": "update", "PATCH": "update", "DELETE": "delete"}


class ActivityMiddleware:
    def __init__(self, get_response: Callable[[HttpRequest], HttpResponse]) -> None:
        self.get_response = get_response

    def __call__(self, request: HttpRequest) -> HttpResponse:
        token = recorded_in_request.set(False)
        try:
            response = self.get_response(request)
            if request.path.startswith("/api/") and not SKIPPED.match(request.path):
                self._trace(request, response)
            return response
        finally:
            recorded_in_request.reset(token)

    def _trace(self, request: HttpRequest, response: HttpResponse) -> None:
        user = getattr(request, "user", None)
        if not getattr(user, "is_authenticated", False):
            return
        status = response.status_code
        method = request.method or "GET"
        if status >= 500:
            return  # rolled back with the request anyway
        if status in (401, 403):
            action = "api.denied"
        elif method in MUTATING and status < 400:
            if recorded_in_request.get():
                return
            action = f"api.{VERBS[method]}"
        elif method == "GET" and getattr(user, "is_superadmin", False) and status < 400:
            if not TEAM_READS.match(request.path):
                return
            action = "platform.viewed"
        else:
            return
        try:
            with transaction.atomic():  # a savepoint: a failure here never spoils the request
                record(
                    action,
                    None,
                    actor=user,
                    actor_label=_label(user),
                    request=request,
                    object_type="api",
                    object_id=_resource(request.path)[:64],
                    after={"method": method, "path": request.path[:200], "status": status},
                )
        except Exception:  # pragma: no cover - traceability must never break the request
            import logging

            logging.getLogger(__name__).exception("activity log failed")


def _label(user: Any) -> str:
    name = getattr(user, "display_name", "") or getattr(user, "username", "")
    return f"Équipe PointQR — {name}" if getattr(user, "is_superadmin", False) else name


def _resource(path: str) -> str:
    """``/api/v1/schedules/<uuid>/`` → ``schedules``: what was touched, without identifiers."""
    parts = [p for p in path.removeprefix("/api/v1/").split("/") if p]
    named = [p for p in parts if not re.fullmatch(r"[0-9a-f-]{8,}|\d+", p)]
    return "/".join(named) or "api"
