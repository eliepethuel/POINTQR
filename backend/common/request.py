"""Typed access to what TenantMiddleware attaches to the request."""

from ipaddress import ip_address
from typing import Any

from django.http import HttpRequest
from rest_framework.throttling import BaseThrottle

from apps.tenancy.models import Company
from common.exceptions import DomainError


def company_of(request: Any) -> Company:
    """The company resolved for this request (DRF ``Request`` or Django ``HttpRequest``)."""
    raw = getattr(request, "_request", request)
    company = getattr(raw, "company", None)
    if not isinstance(company, Company):
        raise DomainError("Entreprise inconnue.", code="unknown_company", status_code=400)
    return company


def client_ip(request: HttpRequest) -> str | None:
    """The caller's address behind our proxies, as the rate limits see it (``NUM_PROXIES``): what
    the caller writes itself in ``X-Forwarded-For`` is not trusted."""
    ident = BaseThrottle().get_ident(request)  # type: ignore[arg-type]
    try:
        return str(ip_address(ident or ""))
    except ValueError:
        return request.META.get("REMOTE_ADDR")
