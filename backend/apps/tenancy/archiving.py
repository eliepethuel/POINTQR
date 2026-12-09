"""Archiving of inactive free spaces (RG-30, PQR-016, ADR-0021).

A company on the free offer with no check-in for 6 months is warned; 30 days later, still
without any check-in, it is archived: sign-in stays possible to read and export the data, but
check-ins are refused and nothing can be changed. Nothing is deleted (RG-26); the PointQR team
reopens the space on request (« Réactiver »).
"""

from datetime import timedelta
from typing import Any

from django.utils import timezone

from apps.audit.services import record

from . import lifecycle
from .models import Company, SubscriptionEvent

INACTIVE_DAYS = 180
NOTICE_DAYS = 30


def _last_activity(company: Company) -> Any:
    from apps.attendance.models import CheckIn

    last = CheckIn.objects.order_by("-server_ts").values_list("server_ts", flat=True).first()
    return last or company.created_at


def check(company: Company) -> str | None:
    """Runs in the company's tenant scope. Returns "warned", "archived" or None."""
    from apps.notifications.models import Notification
    from apps.notifications.services import administrators, notify

    state = lifecycle.state(company)
    if state.offer is None or not state.offer.is_free:
        return None
    now = timezone.now()
    last = _last_activity(company)
    if now - last < timedelta(days=INACTIVE_DAYS):
        return None
    warning = (
        SubscriptionEvent.objects.filter(
            company=company, kind="archive_warning", created_at__gt=last
        )
        .order_by("-created_at")
        .first()
    )
    if warning is None:
        lifecycle.record_event(company, "archive_warning", subscription=state.subscription)
        notify(
            administrators(),
            Notification.Kind.SUBSCRIPTION,
            "Espace inactif : archivage dans 30 jours",
            "Aucun pointage depuis 6 mois sur votre espace gratuit. Sans nouveau pointage dans "
            "les 30 jours, il sera archivé : vos données resteront consultables et exportables.",
            "/app/abonnement",
            email=True,
        )
        return "warned"
    if now - warning.created_at < timedelta(days=NOTICE_DAYS):
        return None
    company.status = Company.Status.ARCHIVED
    company.save(update_fields=["status", "updated_at"])
    lifecycle.record_event(company, "archived", subscription=state.subscription)
    record("company.archived", company, actor=None, actor_label="PointQR (RG-30)")
    lifecycle.forget(company)
    return "archived"
