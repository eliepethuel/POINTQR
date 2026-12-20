"""Notify users in the app and by e-mail (console backend in development)."""

import logging
from collections.abc import Iterable
from typing import Any

from django.conf import settings
from django.core.mail import send_mail
from django.db import transaction

from apps.accounts.models import Role, User
from apps.organization.models import Agent

from .models import Notification

logger = logging.getLogger(__name__)


def notify(
    users: Iterable[User],
    kind: str,
    title: str,
    body: str = "",
    link: str = "",
    *,
    email: bool = False,
) -> list[Notification]:
    users = list(users)
    created = [
        Notification.objects.create(user=u, kind=kind, title=title[:200], body=body, link=link)
        for u in users
    ]
    if created:
        _deliver(created)
    if email:
        recipients = sorted({u.email for u in users if u.email})
        if recipients:

            def _send() -> None:
                try:
                    send_mail(
                        f"[PointQR] {title}",
                        body,
                        settings.DEFAULT_FROM_EMAIL,
                        recipients,
                        fail_silently=False,
                    )
                except Exception:
                    logger.warning("E-mail notification failed", exc_info=True)

            transaction.on_commit(_send)
    return created


def _deliver(created: list[Notification]) -> None:
    """Live in every open tab of the recipient, then as a push on their devices (app closed)."""
    from apps.attendance.events import publish_to_users

    from . import push

    for n in created:
        publish_to_users(
            [n.user_id],
            "notification.created",
            {
                "id": str(n.id),
                "kind": n.kind,
                "title": n.title,
                "body": n.body,
                "link": n.link,
                "created_at": n.created_at.isoformat(),
            },
        )
    if push.enabled():
        from .tasks import push_task

        company_id = str(created[0].company_id)
        ids = [str(n.id) for n in created]
        transaction.on_commit(lambda: push_task.delay(company_id, ids))


def notify_agent(
    agent: Agent, kind: str, title: str, body: str = "", link: str = ""
) -> list[Notification]:
    user = getattr(agent, "user", None)
    return notify([user], kind, title, body, link, email=True) if user else []


def administrators() -> list[User]:
    """Who handles requests, anomalies and alerts: every active administrator (ADR-0016)."""
    return list(
        User.objects.filter(roles__overlap=[Role.OWNER, Role.ADMIN], is_active=True).order_by(
            "created_at"
        )
    )


def section_of(link: str) -> str:
    """The menu entry a notification points to: « /app/demandes?id=… » → « /app/demandes »."""
    path = link.split("?", 1)[0].split("#", 1)[0]
    parts = [p for p in path.split("/") if p]
    if not parts:
        return ""
    keep = 2 if parts[0] in ("app", "plateforme") and len(parts) > 1 else 1
    return "/" + "/".join(parts[:keep])


def unread_by_section(user: User) -> dict[str, int]:
    counts: dict[str, int] = {}
    links = Notification.objects.filter(user=user, read_at__isnull=True).values_list(
        "link", flat=True
    )
    for link in links:
        section = section_of(link)
        if section:
            counts[section] = counts.get(section, 0) + 1
    return counts


def mark_read(user: User, ids: Iterable[Any] | None = None, section: str = "") -> int:
    from django.utils import timezone

    qs = Notification.objects.filter(user=user, read_at__isnull=True)
    if ids is not None:
        qs = qs.filter(id__in=list(ids))
    if section:
        # « /app/demandes » matches « /app/demandes » and « /app/demandes?id=… », not « /app/demandesx ».
        wanted = [n.id for n in qs.only("id", "link") if section_of(n.link) == section]
        qs = qs.filter(id__in=wanted)
    return qs.update(read_at=timezone.now())
