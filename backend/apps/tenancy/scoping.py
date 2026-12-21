"""Helpers so Celery tasks run inside a tenant context (same RLS mechanism as requests)."""

import logging
from collections.abc import Callable
from functools import wraps
from typing import Any, ParamSpec, TypeVar

from django.db.models import QuerySet

from .context import tenant_context
from .models import Company

logger = logging.getLogger(__name__)

P = ParamSpec("P")
R = TypeVar("R")


def for_each_active_company[R](fn: Callable[[Company], R]) -> list[R]:
    """Run ``fn`` once per active company, each time in that company's tenant context."""
    return _for_each(Company.objects.filter(status=Company.Status.ACTIVE), fn)


def for_each_company[R](fn: Callable[[Company], R]) -> list[R]:
    """Same for every company, suspended and archived ones included (data retention)."""
    return _for_each(Company.objects.all(), fn)


def _for_each[R](companies: QuerySet[Company], fn: Callable[[Company], R]) -> list[R]:
    """A failure in one company never stops the others; the task then ends as failed."""
    results, failed = [], []
    for company in companies:
        try:
            with tenant_context(company.id):
                results.append(fn(company))
        except Exception:
            logger.exception("Scheduled job failed for company %s", company.code)
            failed.append(company.code)
    if failed:
        raise RuntimeError(f"Scheduled job failed for: {', '.join(failed)}")
    return results


def in_tenant[**P, R](fn: Callable[P, R]) -> Callable[P, R]:
    """Decorate a task whose first argument is ``company_id``."""

    @wraps(fn)
    def wrapper(*args: P.args, **kwargs: P.kwargs) -> R:
        company_id: Any = kwargs.get("company_id", args[0] if args else None)
        with tenant_context(company_id):
            return fn(*args, **kwargs)

    return wrapper
