"""Control Center services: platform settings, alert follow-up and the global search."""

from typing import Any

from django.core.cache import cache
from django.db.models import Q

from apps.audit.services import record

from .models import AlertEvent, AlertState, PlatformSettings

SETTINGS_CACHE = "pq:control:settings"


# --- platform settings ---------------------------------------------------------------------


def platform_settings() -> PlatformSettings:
    """The settings row, cached a minute: read on hot paths (subscription state, sign-up)."""
    cached = cache.get(SETTINGS_CACHE)
    if cached is not None:
        return cached
    from apps.tenancy.context import tenant_context

    with tenant_context(None, platform=True):
        value = PlatformSettings.load()
    cache.set(SETTINGS_CACHE, value, 60)
    return value


def update_settings(data: dict[str, Any], *, actor: Any, request: Any = None) -> PlatformSettings:
    current = PlatformSettings.load()
    before = {k: getattr(current, k) for k in data}
    for field, value in data.items():
        setattr(current, field, value)
    current.updated_by = actor
    current.save()
    cache.delete(SETTINGS_CACHE)
    changed = {k: v for k, v in data.items() if before[k] != v}
    if changed:
        record(
            "platform.settings_updated",
            current,
            actor=actor,
            actor_label=staff_label(actor),
            request=request,
            before={k: before[k] for k in changed},
            after=changed,
        )
    return current


def grace_days() -> int:
    try:
        return int(platform_settings().grace_days)
    except Exception:  # pragma: no cover - never block the subscription state
        return 15


def reminder_days() -> tuple[int, ...]:
    try:
        days = platform_settings().renewal_reminder_days or [30, 7]
        return tuple(sorted({int(d) for d in days if 0 < int(d) <= 365}, reverse=True))
    except Exception:  # pragma: no cover
        return (30, 7)


# --- alerts --------------------------------------------------------------------------------


def with_follow_up(alerts: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Adds to each live alert its follow-up status; a changed alert is new again."""
    states = {s.key: s for s in AlertState.objects.filter(key__in=[a["key"] for a in alerts])}
    out = []
    for alert in alerts:
        state = states.get(alert["key"])
        if state is None or state.fingerprint != alert["title"]:
            alert = {**alert, "status": AlertState.Status.NEW, "note": "", "handled_by": ""}
        else:
            handler = state.updated_by
            alert = {
                **alert,
                "status": state.status,
                "note": state.note,
                "handled_by": (handler.display_name or handler.username) if handler else "",
            }
        out.append(alert)
    return out


def set_alert_status(
    key: str, title: str, status: str, note: str, *, actor: Any, request: Any = None
) -> AlertState:
    state, _ = AlertState.objects.update_or_create(
        key=key,
        defaults={"fingerprint": title[:300], "status": status, "note": note, "updated_by": actor},
    )
    AlertEvent.objects.create(
        key=key, title=title[:300], status=status, note=note, actor_label=staff_label(actor)
    )
    record(
        "platform.alert_followed",
        None,
        actor=actor,
        actor_label=staff_label(actor),
        request=request,
        object_type="alert",
        object_id=key,
        after={"title": title, "status": status, "note": note},
    )
    return state


# --- global search -------------------------------------------------------------------------


def search(term: str, role: str, limit: int = 8) -> list[dict[str, Any]]:
    """One field for everything the role may see: companies, accounts, invoices, payments."""
    from apps.accounts.models import User
    from apps.billing.models import Invoice, Payment
    from apps.tenancy.models import Company

    term = term.strip()
    if len(term) < 2:
        return []
    results: list[dict[str, Any]] = []
    for c in Company.objects.filter(
        Q(legal_name__icontains=term)
        | Q(code__iexact=term)
        | Q(slug__icontains=term)
        | Q(contact_email__icontains=term)
        | Q(contact_phone__icontains=term)
    )[:limit]:
        results.append(
            {
                "kind": "company",
                "id": str(c.id),
                "label": c.legal_name,
                "detail": f"{c.code} · {c.get_status_display()}",
                "link": f"/plateforme/entreprises?fiche={c.id}",
            }
        )
    if role in {"superadmin", "support"}:
        for u in (
            User.objects.filter(company__isnull=False)
            .filter(
                Q(username__icontains=term)
                | Q(display_name__icontains=term)
                | Q(email__icontains=term)
                | Q(agent__phone__icontains=term)
            )
            .select_related("company")[:limit]
        ):
            results.append(
                {
                    "kind": "user",
                    "id": str(u.id),
                    "label": u.display_name or u.username,
                    "detail": f"{u.company.legal_name if u.company else ''} · {u.username}",
                    "link": f"/plateforme/utilisateurs?q={u.username}",
                }
            )
    if role in {"superadmin", "finance"}:
        for inv in Invoice.objects.filter(
            Q(number__icontains=term) | Q(payment__reference__icontains=term)
        ).select_related("payment")[:limit]:
            results.append(
                {
                    "kind": "invoice",
                    "id": str(inv.id),
                    "label": f"Facture {inv.number}",
                    "detail": f"{(inv.customer or {}).get('legal_name', '')} · {inv.amount_ttc} FCFA",
                    "link": f"/plateforme/factures?q={inv.number}",
                }
            )
        for p in Payment.objects.filter(
            Q(reference__icontains=term) | Q(provider_reference__icontains=term)
        ).select_related("company")[:limit]:
            results.append(
                {
                    "kind": "payment",
                    "id": str(p.id),
                    "label": f"Paiement {p.reference}",
                    "detail": f"{p.company.legal_name if p.company else ''} · "
                    f"{p.get_status_display()} · {p.amount_ttc} FCFA",
                    "link": f"/plateforme/paiements?q={p.reference}",
                }
            )
    return results


def staff_label(user: Any) -> str:
    name = getattr(user, "display_name", "") or getattr(user, "username", "")
    return f"Équipe PointQR — {name}"
