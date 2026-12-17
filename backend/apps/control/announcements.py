"""Announcements of the PointQR team to the companies (in the app, by e-mail, as a banner)."""

from datetime import timedelta
from typing import Any

from django.db.models import QuerySet
from django.utils import timezone

from apps.audit.services import record
from apps.tenancy.context import tenant_context
from common.exceptions import DomainError

from .models import Announcement
from .services import staff_label


def audience(announcement: Announcement) -> list[Any]:
    """The active companies the announcement is for."""
    from apps.tenancy import lifecycle
    from apps.tenancy.models import Company

    companies: QuerySet[Company] = Company.objects.filter(status=Company.Status.ACTIVE)
    kind = announcement.audience
    if kind == Announcement.Audience.SECTOR:
        return list(companies.filter(sector__iexact=announcement.audience_value.strip()))
    if kind == Announcement.Audience.ALL:
        return list(companies)
    today = timezone.localdate()
    chosen = []
    for company in companies:
        state = lifecycle.state(company, today)
        offer = state.offer
        paying = offer is not None and not offer.is_free
        if (
            (kind == Announcement.Audience.FREE and not paying)
            or (kind == Announcement.Audience.PAYING and paying)
            or (
                kind == Announcement.Audience.OFFER
                and offer is not None
                and offer.code == announcement.audience_value
            )
            or (
                kind == Announcement.Audience.EXPIRING
                and paying
                and state.end_date is not None
                and 0 <= (state.end_date - today).days <= 30
            )
        ):
            chosen.append(company)
    return chosen


def send(announcement: Announcement, *, actor: Any, request: Any = None) -> Announcement:
    from apps.notifications.models import Notification
    from apps.notifications.services import administrators, notify

    if announcement.sent_at is not None:
        raise DomainError("Cette annonce a déjà été envoyée.", code="already_sent", status_code=409)
    companies = audience(announcement)
    recipients = 0
    for company in companies:
        with tenant_context(company.id):
            admins = administrators()
            if announcement.in_app or announcement.by_email:
                notify(
                    admins if announcement.in_app else [],
                    Notification.Kind.ANNOUNCEMENT,
                    announcement.title,
                    announcement.body,
                    "",
                    email=False,
                )
                if announcement.by_email:
                    _email(admins, announcement)
            recipients += len(admins)
    announcement.sent_at = timezone.now()
    announcement.companies_reached = len(companies)
    announcement.recipients = recipients
    announcement.company_ids = [str(c.id) for c in companies]
    if announcement.banner and announcement.banner_until is None:
        announcement.banner_until = timezone.now() + timedelta(days=7)
    announcement.save()
    record(
        "platform.announcement_sent",
        announcement,
        actor=actor,
        actor_label=staff_label(actor),
        request=request,
        after={
            "audience": announcement.audience,
            "companies": len(companies),
            "recipients": recipients,
        },
    )
    return announcement


def active_banners(company_id: Any) -> list[Announcement]:
    """Banners to show in a company's application right now."""
    now = timezone.now()
    banners = Announcement.objects.filter(
        banner=True, sent_at__isnull=False, banner_until__gt=now
    ).order_by("-sent_at")
    return [a for a in banners if str(company_id) in (a.company_ids or [])][:3]


def _email(users: list[Any], announcement: Announcement) -> None:
    from django.conf import settings
    from django.core.mail import send_mail

    recipients = sorted({u.email for u in users if u.email})
    if not recipients:
        return
    try:
        send_mail(
            f"[PointQR] {announcement.title}",
            announcement.body,
            settings.DEFAULT_FROM_EMAIL,
            recipients,
            fail_silently=False,
        )
    except Exception:  # an e-mail failure never stops the in-app announcement
        import logging

        logging.getLogger(__name__).exception("announcement e-mail failed")
