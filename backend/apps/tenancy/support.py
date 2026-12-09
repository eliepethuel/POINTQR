"""Support access of the PointQR team to a client's space (EF-48, R20, ADR-0020).

The team member gives a reason and a duration (one hour at most). They receive a token bound
to that company, valid until the end of the access, that reads like an administrator and
writes nothing. Opening and closing are written to the client's own audit log.
"""

from dataclasses import dataclass
from datetime import timedelta
from typing import Any

from django.utils import timezone
from rest_framework_simplejwt.tokens import AccessToken

from apps.audit.services import record
from common.exceptions import DomainError

from .context import tenant_context
from .models import Company, SupportAccess


@dataclass(frozen=True, slots=True)
class Opened:
    access: SupportAccess
    token: str


def open_access(
    staff: Any, company: Company, *, reason: str, minutes: int, request: Any = None
) -> Opened:
    reason = reason.strip()
    if len(reason) < 10:
        raise DomainError(
            "Indiquez un motif précis (10 caractères au moins).", code="reason_required"
        )
    if not 5 <= minutes <= SupportAccess.MAX_MINUTES:
        raise DomainError("Durée de 5 à 60 minutes.", code="invalid_duration")
    if company.status == Company.Status.PENDING:
        raise DomainError(
            "Cette entreprise n'a pas encore confirmé son inscription.", code="company_pending"
        )
    now = timezone.now()
    access = SupportAccess.objects.create(
        company=company,
        staff=staff,
        reason=reason,
        expires_at=now + timedelta(minutes=minutes),
    )
    token = AccessToken.for_user(staff)
    token["company_id"] = str(company.id)
    token["platform"] = False
    token["roles"] = ["admin"]
    token["mfa"] = True
    token["support_access"] = str(access.id)
    token.set_exp(from_time=now, lifetime=timedelta(minutes=minutes))
    with tenant_context(company.id):
        record(
            "support.access_opened",
            company,
            actor=None,
            actor_label=f"Équipe PointQR — {staff.display_name or staff.username}",
            request=request,
            after={"reason": reason, "until": access.expires_at.isoformat()},
        )
    return Opened(access, str(token))


def is_active(access_id: str) -> bool:
    return SupportAccess.objects.filter(
        id=access_id, ended_at__isnull=True, expires_at__gt=timezone.now()
    ).exists()


def end_access(access_id: str, *, request: Any = None) -> None:
    # No join on the staff account: it is a platform row, hidden in the client's RLS scope.
    access = SupportAccess.objects.select_related("company").filter(id=access_id).first()
    if access is None or access.ended_at is not None:
        return
    access.ended_at = timezone.now()
    access.save(update_fields=["ended_at"])
    from apps.accounts.models import User

    with tenant_context(None, platform=True):
        staff = User.objects.get(id=access.staff_id)
    with tenant_context(access.company_id):
        record(
            "support.access_ended",
            access.company,
            actor=None,
            actor_label=f"Équipe PointQR — {staff.display_name or staff.username}",
            request=request,
        )
