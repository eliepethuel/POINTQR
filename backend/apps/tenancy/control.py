"""PointQR Control Center: the state of the whole platform in one read (super-admin overview).

Aggregates only: no attendance detail of any employee leaves a company here. Money figures
(revenue, payments) are given to the super-administrator and the Finance team only.
"""

from dataclasses import dataclass
from datetime import date, datetime, timedelta
from typing import Any

from django.core.cache import cache
from django.db import connection
from django.db.models import Count, Q, Sum
from django.db.models.functions import TruncMonth
from django.utils import timezone

from . import lifecycle, platform
from .models import Company, Signup, SubscriptionEvent

#: A Mobile Money order still pending after this delay deserves a look (never "failed" by itself).
PENDING_PAYMENT_ALERT = timedelta(hours=48)
#: Paid subscriptions ending within this many days raise an alert.
EXPIRY_ALERT_DAYS = 7
MONTHS = 12

EVENT_LABELS = {
    "offer_assigned": "Offre attribuée",
    "offer_changed": "Changement d'offre",
    "granted": "Geste commercial accordé",
    "status_changed": "Changement d'état d'abonnement",
    "archive_warning": "Avertissement d'archivage",
    "archived": "Espace archivé",
}


@dataclass(frozen=True)
class Viewer:
    """Which parts of the overview the member of the PointQR team may see (EF-49)."""

    finance: bool
    support: bool
    tech: bool = False


def viewer_for(user: Any) -> Viewer:
    role = getattr(user, "platform_role", "")
    return Viewer(
        finance=role in {"superadmin", "finance", "auditor"},
        support=role in {"superadmin", "support"},
        tech=role in {"superadmin", "tech"},
    )


def _follow(alerts: list[dict[str, Any]]) -> list[dict[str, Any]]:
    from apps.control.services import with_follow_up

    return with_follow_up(alerts)


def overview(user: Any, today: date | None = None) -> dict[str, Any]:
    today = today or timezone.localdate()
    viewer = viewer_for(user)
    states = _subscription_states(today)
    data: dict[str, Any] = {
        "generated_at": timezone.now(),
        "kpis": _kpis(states),
        "signups_by_month": _signups_by_month(today),
        "subscriptions_by_status": [
            {"key": key, "name": lifecycle.LABELS.get(key, key), "companies": n}
            for key, n in sorted(states.items(), key=lambda kv: -kv[1])
        ],
        "health": _health(),
        "finance": None,
        "activity": _activity(viewer),
        "alerts": _follow(_alerts(viewer, today)),
    }
    if viewer.finance:
        data["finance"] = _finance(today)
    return data


# --- figures -------------------------------------------------------------------------------


def _subscription_states(today: date) -> dict[str, int]:
    states: dict[str, int] = {}
    for company in Company.objects.exclude(status=Company.Status.PENDING):
        status = lifecycle.state(company, today).status
        states[status] = states.get(status, 0) + 1
    return states


def _kpis(states: dict[str, int]) -> dict[str, int]:
    from apps.accounts.models import User
    from apps.organization.models import Agent

    companies = Company.objects.aggregate(
        total=Count("id"),
        active=Count("id", filter=Q(status=Company.Status.ACTIVE)),
        pending=Count("id", filter=Q(status=Company.Status.PENDING)),
        suspended=Count("id", filter=Q(status=Company.Status.SUSPENDED)),
        archived=Count("id", filter=Q(status=Company.Status.ARCHIVED)),
    )
    users = User.objects.filter(company__isnull=False).aggregate(
        total=Count("id"), active=Count("id", filter=Q(is_active=True))
    )
    return {
        "companies": companies["total"],
        "active_companies": companies["active"],
        "pending_companies": companies["pending"],
        "suspended_companies": companies["suspended"],
        "archived_companies": companies["archived"],
        "users": users["total"],
        "active_users": users["active"],
        "agents": Agent.objects.filter(status=Agent.Status.ACTIVE).count(),
        "paying_subscriptions": states.get(lifecycle.Status.ACTIVE, 0)
        + states.get(lifecycle.Status.GRACE, 0),
        "trials": states.get(lifecycle.Status.TRIAL, 0),
        "expired_subscriptions": states.get(lifecycle.Status.READ_ONLY, 0),
        "checkins_today": _checkins_today(),
    }


def _checkins_today() -> int:
    from apps.attendance.models import CheckIn

    return CheckIn.objects.filter(server_ts__date=timezone.localdate()).count()


def _month_starts(today: date) -> list[date]:
    first = today.replace(day=1)
    months = []
    for _ in range(MONTHS):
        months.append(first)
        first = (first - timedelta(days=1)).replace(day=1)
    return list(reversed(months))


def _signups_by_month(today: date) -> list[dict[str, Any]]:
    months = _month_starts(today)
    rows = (
        Company.objects.filter(created_at__date__gte=months[0])
        .annotate(month=TruncMonth("created_at"))
        .values("month")
        .annotate(n=Count("id"))
    )
    counts = {_as_date(r["month"]): r["n"] for r in rows}
    return [{"month": m, "companies": counts.get(m, 0)} for m in months]


def _finance(today: date) -> dict[str, Any]:
    from apps.billing.models import Payment

    months = _month_starts(today)
    paid = Payment.objects.filter(status=Payment.Status.PAID, paid_at__isnull=False)
    rows = (
        paid.filter(paid_at__date__gte=months[0])
        .annotate(month=TruncMonth("paid_at"))
        .values("month")
        .annotate(ht=Sum("amount_ht"), ttc=Sum("amount_ttc"), n=Count("id"))
    )
    by_month: dict[date, dict[str, Any]] = {_as_date(r["month"]): dict(r) for r in rows}
    series: list[dict[str, Any]] = [
        {
            "month": m,
            "amount_ht": int(by_month.get(m, {}).get("ht") or 0),
            "amount_ttc": int(by_month.get(m, {}).get("ttc") or 0),
            "payments": int(by_month.get(m, {}).get("n") or 0),
        }
        for m in months
    ]
    since = timezone.now() - timedelta(days=30)
    recent = Payment.objects.filter(created_at__gte=since).aggregate(
        paid=Count("id", filter=Q(status=Payment.Status.PAID)),
        failed=Count("id", filter=Q(status=Payment.Status.FAILED)),
        pending=Count("id", filter=Q(status=Payment.Status.PENDING)),
    )
    settled = recent["paid"] + recent["failed"]
    current, previous = series[-1], series[-2]
    growth = (
        round((current["amount_ht"] - previous["amount_ht"]) * 100 / previous["amount_ht"], 1)
        if previous["amount_ht"]
        else None
    )
    return {
        "revenue_month_ht": current["amount_ht"],
        "revenue_month_ttc": current["amount_ttc"],
        "revenue_growth_pct": growth,
        "revenue_year_ht": sum(s["amount_ht"] for s in series),
        "pending_payments": Payment.objects.filter(status=Payment.Status.PENDING).count(),
        "pending_amount_ttc": Payment.objects.filter(status=Payment.Status.PENDING).aggregate(
            s=Sum("amount_ttc")
        )["s"]
        or 0,
        "paid_last_30_days": recent["paid"],
        "failed_last_30_days": recent["failed"],
        "success_rate_pct": round(recent["paid"] * 100 / settled, 1) if settled else None,
        "revenue_by_month": series,
    }


def _health() -> list[dict[str, Any]]:
    checks = [("api", "API", True)]
    try:
        with connection.cursor() as cursor:
            cursor.execute("SELECT 1")
        checks.append(("database", "Base de données", True))
    except Exception:  # pragma: no cover - the page would not load either
        checks.append(("database", "Base de données", False))
    try:
        cache.set("pq:control:ping", 1, 10)
        ok = cache.get("pq:control:ping") == 1
    except Exception:
        ok = False
    checks.append(("cache", "Cache et temps réel", ok))
    return [{"key": k, "name": n, "ok": ok} for k, n, ok in checks]


# --- activity and alerts -------------------------------------------------------------------


def _activity(viewer: Viewer, limit: int = 20) -> list[dict[str, Any]]:
    events: list[dict[str, Any]] = []
    for company in Company.objects.order_by("-created_at")[:limit]:
        events.append(
            _event(
                company.created_at,
                "company",
                "Nouvelle entreprise inscrite"
                if company.status == Company.Status.PENDING
                else "Nouvelle entreprise",
                company,
            )
        )
    for ev in SubscriptionEvent.objects.select_related("company").order_by("-created_at")[:limit]:
        events.append(
            _event(ev.created_at, "subscription", EVENT_LABELS.get(ev.kind, ev.kind), ev.company)
        )
    if viewer.finance:
        from apps.billing.models import Payment

        for p in (
            Payment.objects.select_related("company")
            .exclude(status=Payment.Status.PENDING)
            .order_by("-created_at")[:limit]
        ):
            labels: dict[str, str] = {
                Payment.Status.PAID.value: "Paiement confirmé",
                Payment.Status.FAILED.value: "Paiement échoué",
                Payment.Status.CANCELLED.value: "Paiement annulé",
            }
            label = labels.get(str(p.status), "Paiement")
            events.append(
                _event(
                    p.paid_at or p.created_at,
                    "payment",
                    f"{label} · {p.amount_ttc:,} FCFA".replace(",", " "),
                    p.company,
                    level="danger" if p.status == Payment.Status.FAILED else "info",
                )
            )
    events.sort(key=lambda e: e["at"], reverse=True)
    return events[:limit]


def _alerts(viewer: Viewer, today: date) -> list[dict[str, Any]]:
    alerts: list[dict[str, Any]] = []
    pending = Company.objects.filter(status=Company.Status.PENDING)
    unconfirmed = Signup.objects.filter(
        company__in=pending, confirmed_at__isnull=True, expires_at__lt=timezone.now()
    ).count()
    if pending.exists():
        alerts.append(
            {
                "key": "pending_signups",
                "level": "info",
                "title": f"{pending.count()} inscription(s) en attente de confirmation",
                "detail": f"dont {unconfirmed} dont le lien a expiré"
                if unconfirmed
                else "Le lien de confirmation a été envoyé par e-mail.",
                "link": "entreprises",
            }
        )
    suspended = Company.objects.filter(status=Company.Status.SUSPENDED).count()
    if suspended:
        alerts.append(
            {
                "key": "suspended",
                "level": "warning",
                "title": f"{suspended} entreprise(s) suspendue(s)",
                "detail": "Leurs utilisateurs ne peuvent plus se connecter.",
                "link": "entreprises",
            }
        )
    if viewer.finance:
        from apps.billing.models import Payment

        failed = Payment.objects.filter(
            status=Payment.Status.FAILED, created_at__gte=timezone.now() - timedelta(days=7)
        ).count()
        if failed:
            alerts.append(
                {
                    "key": "failed_payments",
                    "level": "danger",
                    "title": f"{failed} paiement(s) échoué(s) cette semaine",
                    "detail": "Vérifiez auprès du prestataire et relancez l'entreprise.",
                    "link": "paiements",
                }
            )
        stale = Payment.objects.filter(
            status=Payment.Status.PENDING, created_at__lt=timezone.now() - PENDING_PAYMENT_ALERT
        ).count()
        if stale:
            alerts.append(
                {
                    "key": "stale_payments",
                    "level": "warning",
                    "title": f"{stale} paiement(s) en attente depuis plus de 48 h",
                    "detail": "Un virement à confirmer ou une réponse du prestataire à vérifier.",
                    "link": "paiements",
                }
            )
        expiring = [r for r in platform.renewals(EXPIRY_ALERT_DAYS) if r["days_left"] >= 0]
        if expiring:
            alerts.append(
                {
                    "key": "expiring",
                    "level": "warning",
                    "title": f"{len(expiring)} abonnement(s) expirent sous {EXPIRY_ALERT_DAYS} jours",
                    "detail": ", ".join(r["company"] for r in expiring[:3])
                    + ("…" if len(expiring) > 3 else ""),
                    "link": "renouvellements",
                }
            )
    if viewer.support:
        from apps.control.models import SupportTicket

        waiting = SupportTicket.objects.filter(status=SupportTicket.Status.OPEN).count()
        critical = SupportTicket.objects.filter(
            priority=SupportTicket.Priority.CRITICAL,
            status__in=[SupportTicket.Status.OPEN, SupportTicket.Status.IN_PROGRESS],
        ).count()
        if waiting:
            alerts.append(
                {
                    "key": "tickets_open",
                    "level": "danger" if critical else "warning",
                    "title": f"{waiting} ticket(s) de support sans réponse",
                    "detail": f"dont {critical} critique(s)" if critical else "À traiter.",
                    "link": "support",
                }
            )
    if viewer.finance or viewer.tech:
        from apps.billing.models import WebhookEvent

        bad = WebhookEvent.objects.filter(
            outcome__in=[WebhookEvent.Outcome.ERROR, WebhookEvent.Outcome.REJECTED],
            received_at__gte=timezone.now() - timedelta(days=1),
        ).count()
        if bad:
            alerts.append(
                {
                    "key": "webhooks",
                    "level": "danger",
                    "title": f"{bad} notification(s) du prestataire en échec (24 h)",
                    "detail": "Signature refusée ou paiement introuvable : à vérifier.",
                    "link": "integrations",
                }
            )
    if viewer.tech:
        from apps.control.ops import backups

        state = backups()
        if state["folder_visible"] and not state["fresh"]:
            alerts.append(
                {
                    "key": "backup_stale",
                    "level": "danger",
                    "title": "Aucune sauvegarde récente de la base",
                    "detail": "La dernière date de plus de 26 h.",
                    "link": "technique",
                }
            )
    for check in _health():
        if not check["ok"]:
            alerts.append(
                {
                    "key": f"health_{check['key']}",
                    "level": "danger",
                    "title": f"{check['name']} : anomalie",
                    "detail": "Le contrôle technique a échoué à l'instant.",
                    "link": "",
                }
            )
    order = {"danger": 0, "warning": 1, "info": 2}
    return sorted(alerts, key=lambda a: order[a["level"]])


def _event(
    at: datetime, kind: str, label: str, company: Company | None, level: str = "info"
) -> dict[str, Any]:
    return {
        "at": at,
        "kind": kind,
        "label": label,
        "level": level,
        "company_id": str(company.id) if company else None,
        "company": company.legal_name if company else "Entreprise supprimée",
    }


def _as_date(value: Any) -> date:
    return value.date() if isinstance(value, datetime) else value
