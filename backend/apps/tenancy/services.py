"""Company lifecycle (super-admin) — EF-01 to EF-03."""

from typing import Any

from django.db import transaction

from apps.audit.services import record
from common.exceptions import DomainError

from . import lifecycle
from .context import tenant_context
from .models import Company, Subscription


def onboard_company(data: dict[str, Any], *, actor: Any, request: Any = None) -> Company:
    from apps.accounts.models import Role, User

    with transaction.atomic():
        company = Company.objects.create(
            legal_name=data["legal_name"],
            slug=data["slug"],
            code=data["code"],
            sector=data.get("sector", ""),
            timezone=data.get("timezone", "Africa/Abidjan"),
            contact_name=data.get("contact_name", ""),
            contact_email=data.get("contact_email", ""),
        )
        offer = data.get("offer") or lifecycle.free_offer()
        if offer is None:
            raise DomainError("Aucune offre n'est configurée.", code="no_offer")
        lifecycle.assign_offer(
            company,
            offer,
            author=actor,
            billing=data.get("billing", Subscription.Billing.MONTHLY),
            start_date=data.get("start_date"),
            end_date=data.get("end_date"),
            trial_days=data.get("trial_days", 0),
            pioneer_discount=data.get("pioneer_discount", False),
        )
        with tenant_context(company.id):
            User.objects.create_user(
                data["admin_username"],
                data["admin_password"],
                company=company,
                email=data.get("admin_email", ""),
                display_name="Administrateur",
                roles=[Role.OWNER],
            )
            record("company.onboarded", company, actor=actor, request=request)
    return company


def set_status(company: Company, status: str, *, actor: Any, request: Any = None) -> Company:
    """Suspension blocks logins and check-ins; data is kept (EF-03)."""
    before = company.status
    company.status = status
    company.save(update_fields=["status", "updated_at"])
    with tenant_context(company.id):
        record(
            f"company.{status}",
            company,
            actor=actor,
            request=request,
            before={"status": before},
            after={"status": status},
        )
    return company
