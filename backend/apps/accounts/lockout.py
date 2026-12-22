"""django-axes lockout answer in the API error format (RFC 7807) instead of an HTML page."""

from typing import Any

from django.http import HttpRequest, HttpResponseBase, JsonResponse

from common.exceptions import PROBLEM_CONTENT_TYPE, problem


def lockout_response(
    request: HttpRequest, original_response: Any = None, credentials: Any = None
) -> HttpResponseBase:
    if getattr(original_response, "status_code", None) == 429:
        return original_response  # the login service already says how long to wait
    body = problem(429, "Compte bloqué après 5 échecs. Réessayez plus tard.", "account_locked")
    return JsonResponse(body, status=429, content_type=PROBLEM_CONTENT_TYPE)
