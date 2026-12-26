"""Technical side of the Control Center: health, backups, integrations, payment statistics,
retention and financial reports. Read-only checks, except the explicit connection tests."""

import os
import shutil
from datetime import UTC, date, datetime, timedelta
from pathlib import Path
from typing import Any

from django.conf import settings
from django.core.cache import cache
from django.db import connection
from django.db.models import Avg, Count, DurationField, ExpressionWrapper, F, Q, Sum
from django.utils import timezone

from . import metrics

#: A backup older than this raises an alert (the dump runs once a day).
BACKUP_MAX_AGE = timedelta(hours=26)


# --- health and performance ----------------------------------------------------------------


def monitoring() -> dict[str, Any]:
    """Each measure on its own: one failing check never hides the others."""
    empty_requests = {
        "requests": 0,
        "requests_per_minute": 0,
        "errors_4xx": 0,
        "errors_5xx": 0,
        "mean_ms": 0,
        "series": [],
    }
    return {
        "checked_at": timezone.now(),
        "version": getattr(settings, "APP_VERSION", ""),
        "requests": _safe(metrics.last_hour, empty_requests),
        "database": _safe(_database, {"size_bytes": 0, "connections": 0, "active": 0}),
        "queue": _safe(_queue, {"ok": False, "waiting": None}),
        "disk": _safe(_disk, {"total_bytes": 0, "used_bytes": 0, "free_bytes": 0, "used_pct": 0}),
        "tasks": _safe(_tasks, []),
    }


def _safe(check: Any, fallback: Any) -> Any:
    import logging

    try:
        return check()
    except Exception:
        logging.getLogger(__name__).exception("monitoring check failed")
        return fallback


def _database() -> dict[str, Any]:
    with connection.cursor() as cursor:
        cursor.execute("SELECT pg_database_size(current_database())")
        size = int(cursor.fetchone()[0])
        cursor.execute(
            "SELECT count(*), count(*) FILTER (WHERE state = 'active') "
            "FROM pg_stat_activity WHERE datname = current_database()"
        )
        total, active = cursor.fetchone()
    return {"size_bytes": size, "connections": int(total), "active": int(active)}


def _queue() -> dict[str, Any]:
    """Background jobs waiting in the broker (Celery's default queue)."""
    try:
        import redis

        client = redis.Redis.from_url(settings.CELERY_BROKER_URL, socket_timeout=2)
        return {"ok": True, "waiting": int(client.llen("celery"))}
    except Exception:
        return {"ok": False, "waiting": None}


def _disk() -> dict[str, Any]:
    target = Path(settings.MEDIA_ROOT)
    target = target if target.exists() else Path("/")
    usage = shutil.disk_usage(target)
    return {
        "total_bytes": usage.total,
        "used_bytes": usage.used,
        "free_bytes": usage.free,
        "used_pct": round(usage.used * 100 / usage.total, 1) if usage.total else 0,
    }


def _tasks() -> list[dict[str, Any]]:
    """Last run of the scheduled jobs (django-celery-beat), to spot a stopped scheduler."""
    try:
        from django_celery_beat.models import PeriodicTask
    except ImportError:  # pragma: no cover
        return []
    return [
        {"name": t.name, "task": t.task, "last_run_at": t.last_run_at, "enabled": t.enabled}
        for t in PeriodicTask.objects.exclude(task__startswith="celery.").order_by("name")
    ]


# --- backups -------------------------------------------------------------------------------


def backups() -> dict[str, Any]:
    from .services import platform_settings

    folder = Path(getattr(settings, "BACKUP_DIR", "") or "/backups")
    files: list[dict[str, Any]] = []
    if folder.is_dir():
        for path in sorted(folder.glob("pointqr-*.dump"), reverse=True)[:30]:
            stat = path.stat()
            files.append(
                {
                    "name": path.name,
                    "size_bytes": stat.st_size,
                    "created_at": datetime.fromtimestamp(stat.st_mtime, tz=UTC),
                }
            )
    last = files[0] if files else None
    fresh = bool(last and timezone.now() - last["created_at"] <= BACKUP_MAX_AGE)
    conf = platform_settings()
    return {
        "folder_visible": folder.is_dir(),
        "location": "Serveur, dossier des sauvegardes (copie quotidienne sur le PC)",
        "keep_days": int(os.environ.get("BACKUP_KEEP_DAYS", "14")),
        "last": last,
        "fresh": fresh,
        "files": files,
        "last_restore_test_at": conf.last_restore_test_at,
        "last_restore_test_note": conf.last_restore_test_note,
    }


# --- integrations --------------------------------------------------------------------------


def integrations() -> list[dict[str, Any]]:
    from apps.billing.models import WebhookEvent

    provider = settings.PAYMENT_PROVIDER or "aucun"
    last_hook = WebhookEvent.objects.order_by("-received_at").first()
    hooks = WebhookEvent.objects.filter(received_at__gte=timezone.now() - timedelta(days=30))
    by_outcome = dict(hooks.values_list("outcome").annotate(n=Count("id")))
    jeko_ready = bool(settings.JEKO_API_KEY and settings.JEKO_STORE_ID)
    email_url = os.environ.get("EMAIL_URL", "")
    return [
        {
            "key": "payments",
            "name": "Paiement Mobile Money",
            "provider": provider,
            "mode": "Production" if provider == "jeko" and jeko_ready else "Test / désactivé",
            "configured": provider in {"jeko", "feexpay", "webhook"},
            "detail": "Jèko : clés et boutique renseignées"
            if jeko_ready
            else "Clés Jèko absentes : seul le virement est ouvert.",
            "webhook_url": f"{settings.FRONTEND_URL}/api/v1/billing/webhook/",
            "webhooks_30_days": {k: int(v) for k, v in by_outcome.items()},
            "last_event_at": last_hook.received_at if last_hook else None,
            "testable": provider == "jeko",
        },
        {
            "key": "email",
            "name": "E-mail",
            "provider": _host(email_url) or "console (développement)",
            "mode": "Production" if email_url.startswith("smtp") else "Développement",
            "configured": bool(email_url),
            "detail": "Secours : " + (_host(os.environ.get("EMAIL_FALLBACK_URL", "")) or "aucun"),
            "webhook_url": "",
            "webhooks_30_days": {},
            "last_event_at": None,
            "testable": True,
        },
        {
            "key": "storage",
            "name": "Stockage des fichiers",
            "provider": "S3" if os.environ.get("AWS_STORAGE_BUCKET_NAME") else "disque local",
            "mode": "Production" if not settings.DEBUG else "Développement",
            "configured": True,
            "detail": os.environ.get("AWS_STORAGE_BUCKET_NAME", str(settings.MEDIA_ROOT)),
            "webhook_url": "",
            "webhooks_30_days": {},
            "last_event_at": None,
            "testable": True,
        },
        {
            "key": "push",
            "name": "Notifications push",
            "provider": "Web Push (VAPID)",
            "mode": "Production" if settings.VAPID_PUBLIC_KEY else "Désactivé",
            "configured": bool(settings.VAPID_PUBLIC_KEY and settings.VAPID_PRIVATE_KEY),
            "detail": settings.VAPID_SUBJECT,
            "webhook_url": "",
            "webhooks_30_days": {},
            "last_event_at": None,
            "testable": False,
        },
    ]


def test_integration(key: str, user: Any) -> tuple[bool, str]:
    """A real round trip, without showing any secret: True and a message, or False and why."""
    try:
        if key == "payments":
            from apps.billing import jeko

            stores = jeko.stores()
            return True, f"Jèko répond : {len(stores)} boutique(s) visible(s)."
        if key == "email":
            from common.emails import build_email

            if not user.email:
                return False, "Renseignez d'abord votre e-mail dans « Mon profil »."
            build_email(
                "[PointQR] Test d'envoi",
                "Ce message confirme que l'envoi d'e-mails fonctionne.",
                [user.email],
                name=user.display_name,
            ).send()
            return True, f"E-mail de test envoyé à {user.email}."
        if key == "storage":
            from django.core.files.base import ContentFile
            from django.core.files.storage import default_storage

            name = default_storage.save("control/test.txt", ContentFile(b"ok"))
            default_storage.delete(name)
            return True, "Écriture et suppression d'un fichier de test réussies."
        if key == "cache":
            cache.set("pq:control:test", 1, 5)
            return cache.get("pq:control:test") == 1, "Cache joignable."
    except Exception as err:  # the reason, never a secret
        return False, f"Échec : {type(err).__name__}."
    return False, "Ce service ne se teste pas depuis la console."


def _host(url: str) -> str:
    from urllib.parse import urlparse

    if not url:
        return ""
    parsed = urlparse(url)
    return parsed.hostname or parsed.scheme


# --- payments ------------------------------------------------------------------------------


def payment_stats(days: int = 90) -> dict[str, Any]:
    from apps.billing.models import Payment

    since = timezone.now() - timedelta(days=days)
    qs = Payment.objects.filter(created_at__gte=since)
    rows = []
    for method, label in Payment.Method.choices:
        part = qs.filter(method=method)
        agg = part.aggregate(
            total=Count("id"),
            paid=Count("id", filter=Q(status=Payment.Status.PAID)),
            failed=Count("id", filter=Q(status=Payment.Status.FAILED)),
            pending=Count("id", filter=Q(status=Payment.Status.PENDING)),
            amount=Sum("amount_ttc", filter=Q(status=Payment.Status.PAID)),
        )
        if not agg["total"]:
            continue
        settled = agg["paid"] + agg["failed"]
        rows.append(
            {
                "method": method,
                "label": label,
                "attempts": agg["total"],
                "paid": agg["paid"],
                "failed": agg["failed"],
                "pending": agg["pending"],
                "amount_ttc": agg["amount"] or 0,
                "success_rate_pct": round(agg["paid"] * 100 / settled, 1) if settled else None,
            }
        )
    delay = (
        qs.filter(status=Payment.Status.PAID, paid_at__isnull=False)
        .annotate(d=ExpressionWrapper(F("paid_at") - F("created_at"), output_field=DurationField()))
        .aggregate(avg=Avg("d"))["avg"]
    )
    totals = qs.aggregate(
        total=Count("id"),
        paid=Count("id", filter=Q(status=Payment.Status.PAID)),
        failed=Count("id", filter=Q(status=Payment.Status.FAILED)),
        pending=Count("id", filter=Q(status=Payment.Status.PENDING)),
        amount=Sum("amount_ttc", filter=Q(status=Payment.Status.PAID)),
        ht=Sum("amount_ht", filter=Q(status=Payment.Status.PAID)),
        vat=Sum("vat", filter=Q(status=Payment.Status.PAID)),
    )
    return {
        "days": days,
        "attempts": totals["total"],
        "paid": totals["paid"],
        "failed": totals["failed"],
        "pending": totals["pending"],
        "amount_ttc": totals["amount"] or 0,
        "amount_ht": totals["ht"] or 0,
        "vat": totals["vat"] or 0,
        "mean_confirmation_minutes": round(delay.total_seconds() / 60, 1) if delay else None,
        "by_method": rows,
    }


# --- retention and commercial analysis -----------------------------------------------------


def retention(today: date | None = None) -> dict[str, Any]:
    """Who stays: renewals, churn per month, time as a paying client, free → paid."""
    from apps.billing.models import Payment
    from apps.tenancy import lifecycle
    from apps.tenancy.models import Company, SubscriptionEvent

    today = today or timezone.localdate()
    companies = list(Company.objects.exclude(status=Company.Status.PENDING))
    paying, lost, durations = 0, 0, []
    for company in companies:
        state = lifecycle.state(company, today)
        if state.offer is not None and not state.offer.is_free:
            if state.status in {lifecycle.Status.ACTIVE, lifecycle.Status.GRACE}:
                paying += 1
            elif state.status == lifecycle.Status.READ_ONLY:
                lost += 1
    paid = Payment.objects.filter(
        status=Payment.Status.PAID, kind=Payment.Kind.SUBSCRIPTION, company__isnull=False
    )
    per_company = paid.values("company").annotate(n=Count("id"), months=Sum("months"))
    renewed = sum(1 for r in per_company if r["n"] > 1)
    payers = len(per_company)
    durations = [r["months"] or 0 for r in per_company]
    converted = (
        SubscriptionEvent.objects.filter(kind="offer_changed")
        .filter(before__offer__in=["gratuit"])
        .values("company")
        .distinct()
        .count()
    )
    months = []
    first = today.replace(day=1)
    for _ in range(12):
        nxt = (first + timedelta(days=32)).replace(day=1)
        months.append(
            {
                "month": first,
                "new_companies": Company.objects.filter(
                    created_at__date__gte=first, created_at__date__lt=nxt
                ).count(),
                "lost": SubscriptionEvent.objects.filter(
                    kind="status_changed",
                    after__status=lifecycle.Status.READ_ONLY,
                    created_at__date__gte=first,
                    created_at__date__lt=nxt,
                ).count(),
                "new_paying": paid.filter(paid_at__date__gte=first, paid_at__date__lt=nxt)
                .values("company")
                .distinct()
                .count(),
            }
        )
        first = (first - timedelta(days=1)).replace(day=1)
    sectors = (
        Company.objects.exclude(status=Company.Status.PENDING)
        .values("sector")
        .annotate(n=Count("id"))
        .order_by("-n")[:10]
    )
    return {
        "paying_now": paying,
        "lost_now": lost,
        "payers_ever": payers,
        "renewal_rate_pct": round(renewed * 100 / payers, 1) if payers else None,
        "mean_paid_months": round(sum(durations) / len(durations), 1) if durations else None,
        "free_to_paid": converted,
        "by_month": list(reversed(months)),
        "sectors": [
            {"sector": s["sector"] or "Non renseigné", "companies": s["n"]} for s in sectors
        ],
    }


def financial_rows(year: int) -> list[list[Any]]:
    """Paid payments of a year, one line each, for the accountant's spreadsheet."""
    from apps.billing.models import Payment

    rows: list[list[Any]] = []
    for p in (
        Payment.objects.filter(status=Payment.Status.PAID, paid_at__year=year)
        .select_related("company", "offer", "promo_code__partner", "invoice")
        .order_by("paid_at")
    ):
        partner = p.promo_code.partner if p.promo_code and p.promo_code.partner else None
        commission = round(p.amount_ht * float(partner.commission_percent) / 100) if partner else 0
        rows.append(
            [
                p.paid_at.date() if p.paid_at else "",
                getattr(getattr(p, "invoice", None), "number", ""),
                p.reference,
                p.company.legal_name if p.company else "Entreprise supprimée",
                p.get_kind_display(),
                p.offer.name if p.offer else "",
                p.get_method_display(),
                p.amount_ht + p.discount,
                p.discount,
                p.amount_ht,
                p.vat,
                p.amount_ttc,
                p.promo_code.code if p.promo_code else "",
                partner.name if partner else "",
                commission,
            ]
        )
    return rows


FINANCIAL_HEADER = [
    "Date",
    "Facture",
    "Référence",
    "Entreprise",
    "Nature",
    "Offre",
    "Moyen",
    "Montant brut HT",
    "Remise",
    "HT",
    "TVA",
    "TTC",
    "Code promo",
    "Partenaire",
    "Commission partenaire",
]
