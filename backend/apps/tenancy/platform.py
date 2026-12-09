"""PointQR team console: the company record and the team's actions (EF-46, EF-47, EF-49).

The team reads accounts, counts and the subscription, never the HR data of a client (agents,
check-ins) outside a support access (EF-48). Every action is written to the client's audit log.
"""

from typing import Any

from django.db import transaction
from django.db.models import Count, Q
from django.utils import timezone

from apps.audit.services import record
from common.exceptions import DomainError

from . import lifecycle
from .context import tenant_context
from .models import Company, Signup


def _staff_label(staff: Any) -> str:
    return f"Équipe PointQR — {getattr(staff, 'display_name', '') or staff.username}"


def overview(company: Company) -> dict[str, Any]:
    """Everything the team needs to help a client, without their HR data (EF-46)."""
    from apps.accounts.models import Role, User
    from apps.kiosks.models import Kiosk
    from apps.organization.models import Agent, Site

    with tenant_context(company.id):
        accounts = User.objects.filter(company=company).aggregate(
            total=Count("id"),
            active=Count("id", filter=Q(is_active=True)),
            agents_with_account=Count("id", filter=Q(agent__isnull=False)),
        )
        administrators = [
            {
                "id": str(u.id),
                "name": u.display_name or u.username,
                "username": u.username,
                "email": u.email,
                "owner": Role.OWNER in u.roles,
                "is_active": u.is_active,
                "last_login": u.last_login,
            }
            for u in User.objects.filter(
                company=company, roles__overlap=[Role.OWNER, Role.ADMIN]
            ).order_by("created_at")
        ]
        agents = Agent.objects.aggregate(
            active=Count("id", filter=Q(status=Agent.Status.ACTIVE)),
            pending=Count("id", filter=Q(status=Agent.Status.PENDING)),
            inactive=Count("id", filter=Q(status=Agent.Status.INACTIVE)),
        )
        sites = Site.objects.filter(is_active=True).count()
        kiosks = Kiosk.objects.filter(revoked_at__isnull=True).count()
    signup = Signup.objects.filter(company=company).first()
    return {
        "administrators": administrators,
        "accounts": accounts,
        "agents": agents,
        "sites": sites,
        "kiosks": kiosks,
        "signup": (
            {
                "email": signup.email,
                "created_at": signup.created_at,
                "confirmed_at": signup.confirmed_at,
                "terms_version": signup.terms_version,
                "dpa_version": signup.dpa_version,
            }
            if signup
            else None
        ),
        "support_accesses": [
            {
                "id": str(a.id),
                "staff": a.staff.display_name or a.staff.username,
                "reason": a.reason,
                "started_at": a.started_at,
                "expires_at": a.expires_at,
                "ended_at": a.ended_at,
            }
            for a in company.support_accesses.select_related("staff")[:20]
        ],
    }


def reassign_owner(
    company: Company, user_id: str, *, reason: str, staff: Any, request: Any = None
) -> None:
    """EF-47: change the main administrator on a verified request (the owner left, …)."""
    from apps.accounts.models import Role, User

    if len(reason.strip()) < 10:
        raise DomainError("Indiquez comment la demande a été vérifiée.", code="reason_required")
    with tenant_context(company.id), transaction.atomic():
        target = User.objects.filter(company=company, id=user_id, is_active=True).first()
        if target is None:
            raise DomainError("Choisissez un compte actif de l'entreprise.", code="invalid_target")
        current = User.objects.filter(company=company, roles__contains=[Role.OWNER]).first()
        if current is not None and current.id == target.id:
            return
        if current is not None:
            keep = [Role.AGENT] if Role.AGENT in current.roles else []
            current.roles = sorted({Role.ADMIN, *keep})
            current.save(update_fields=["roles"])
        keep = [Role.AGENT] if Role.AGENT in target.roles else []
        target.roles = sorted({Role.OWNER, *keep})
        target.save(update_fields=["roles"])
        record(
            "company.owner_reassigned",
            target,
            actor=None,
            actor_label=_staff_label(staff),
            request=request,
            before={"owner": current.username if current else None},
            after={"owner": target.username, "reason": reason.strip()},
        )


def unlock(company: Company, username: str, *, staff: Any, request: Any = None) -> None:
    """Support: lift the lock after 5 failed sign-ins (ENF-11) for one account."""
    from axes.utils import reset

    from apps.accounts.models import build_login

    login = build_login(company.slug, username)
    reset(username=login)
    with tenant_context(company.id):
        record(
            "user.unlocked",
            company,
            actor=None,
            actor_label=_staff_label(staff),
            request=request,
            after={"username": username.strip().lower()},
        )


def resend_confirmation(company: Company) -> None:
    """Support: a new confirmation link for a sign-up still « en attente » (EF-50)."""
    from . import signup as signup_service

    pending = Signup.objects.filter(company=company, confirmed_at__isnull=True).first()
    if pending is None or company.status != Company.Status.PENDING:
        raise DomainError("Cette inscription est déjà confirmée.", code="already_confirmed")
    with transaction.atomic():
        link = signup_service._new_link(pending)
        pending.save(update_fields=["token_hash", "expires_at"])
        signup_service._send("confirm", pending.email, company=company.legal_name, link=link)


def renewals(days: int = 30) -> list[dict[str, Any]]:
    """Finance: paid subscriptions ending within ``days`` (or in grace), soonest first."""
    today = timezone.localdate()
    found = []
    for company in Company.objects.exclude(status=Company.Status.PENDING):
        state = lifecycle.state(company, today)
        if state.end_date is None or state.offer is None or state.offer.is_free:
            continue
        left = (state.end_date - today).days
        if left <= days:
            found.append(
                {
                    "company_id": str(company.id),
                    "company": company.legal_name,
                    "offer": state.offer.name,
                    "end_date": state.end_date,
                    "days_left": left,
                    "status": state.status,
                }
            )
    return sorted(found, key=lambda r: r["days_left"])
