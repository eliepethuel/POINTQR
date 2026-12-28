"""Joining a company with a collective QR or code (EF-52, EF-53, RG-18, RG-19, ADR-0019).

The company code alone gives no right: only a valid join code does. The person who uses it
becomes an agent « en attente » who cannot check in until an administrator validates them and
gives their employee number, site and schedule. If the code names an e-mail domain and the
person confirms an address of that domain, the validation is automatic.
"""

import secrets
from dataclasses import dataclass
from datetime import timedelta
from typing import Any

from django.conf import settings
from django.contrib.auth.password_validation import validate_password
from django.core import signing
from django.core.cache import cache
from django.core.exceptions import ValidationError
from django.db import transaction
from django.utils import timezone

from apps.audit.services import record
from apps.organization.models import Agent
from apps.organization.services import ensure_badge_key, next_employee_number
from apps.tenancy import lifecycle
from apps.tenancy.context import tenant_context
from apps.tenancy.models import Company
from common.crypto import link_code
from common.exceptions import DomainError

from .models import JoinCode, Role, User

ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"  # no 0/O, 1/I: read aloud or typed by hand
CONFIRM_SALT = "pointqr.join.confirm"
CONFIRM_KEY = "pq:join:confirm:"
CONFIRM_SECONDS = 48 * 3600


@dataclass(frozen=True, slots=True)
class Joined:
    state: str  # "pending" (wait for an administrator) · "confirm_email" (domain check)
    username: str
    org_unit: Any = None


def unit_fields(unit: Any) -> dict[str, str]:
    """The unit shown to the person who joins: « Service : Comptabilité »."""
    return {"org_unit": unit.name if unit else "", "org_unit_kind": unit.kind if unit else ""}


def _new_code() -> str:
    for _ in range(20):
        code = "".join(secrets.choice(ALPHABET) for _ in range(8))
        if not JoinCode.objects.filter(code=code).exists():
            return code
    raise DomainError("Réessayez dans un instant.", code="code_unavailable", status_code=503)


def join_link(company: Company, code: str) -> str:
    return f"{settings.FRONTEND_URL}/rejoindre/{company.code}/{code}"


def create_code(
    *,
    label: str,
    days: int,
    max_uses: int | None,
    email_domain: str,
    site: Any,
    org_unit: Any = None,
    actor: Any,
    request: Any = None,
) -> JoinCode:
    domain = email_domain.strip().lower().lstrip("@")
    jc = JoinCode.objects.create(
        code=_new_code(),
        label=label,
        expires_at=timezone.now() + timedelta(days=days),
        max_uses=max_uses,
        email_domain=domain,
        site=site,
        org_unit=org_unit,
        created_by=actor if getattr(actor, "is_authenticated", False) else None,
    )
    record(
        "join_code.created",
        jc,
        actor=actor,
        request=request,
        after={
            "code": jc.code,
            "days": days,
            "max_uses": max_uses,
            "domain": domain,
            "org_unit": org_unit.name if org_unit else None,
        },
    )
    return jc


def revoke(jc: JoinCode, *, actor: Any, request: Any = None) -> JoinCode:
    if jc.revoked_at is None:
        jc.revoked_at = timezone.now()
        jc.save(update_fields=["revoked_at"])
        record("join_code.revoked", jc, actor=actor, request=request)
    return jc


def state_of(jc: JoinCode) -> str:
    if jc.revoked_at is not None:
        return "revoked"
    if jc.expires_at <= timezone.now():
        return "expired"
    if jc.max_uses is not None and jc.uses >= jc.max_uses:
        return "exhausted"
    return "active"


def _valid(code: str, *, lock: bool = False) -> JoinCode:
    qs = JoinCode.objects.select_for_update() if lock else JoinCode.objects
    jc = qs.filter(code=code.strip().upper()).first()
    if jc is None or state_of(jc) != "active":
        raise DomainError(
            "Ce code d'adhésion est invalide, expiré ou épuisé : demandez-en un nouveau à "
            "votre administrateur.",
            code="join_code_invalid",
        )
    return jc


def check(company: Company, code: str) -> dict[str, Any]:
    if not company.is_active:
        raise DomainError(
            "Cette entreprise est suspendue.", code="company_suspended", status_code=403
        )
    with tenant_context(company.id):
        jc = _valid(code)
        return {
            "company": company.legal_name,
            "code_label": jc.label,
            "email_domain": jc.email_domain,
            **unit_fields(jc.org_unit),
        }


def join(company: Company, code: str, data: dict[str, Any], *, request: Any = None) -> Joined:
    if not company.is_active:
        raise DomainError(
            "Cette entreprise est suspendue.", code="company_suspended", status_code=403
        )
    try:
        validate_password(data["password"])
    except ValidationError as exc:
        raise DomainError(" ".join(exc.messages), code="weak_password") from exc
    email = data["email"].strip().lower()
    with tenant_context(company.id), transaction.atomic():
        jc = _valid(code, lock=True)
        if User.objects.filter(username=email).exists():
            raise DomainError(
                "Cette adresse a déjà un compte dans cette entreprise : connectez-vous.",
                code="already_member",
                status_code=409,
            )
        agent = Agent(
            employee_number=next_employee_number(),  # 001, 002… ; may be changed at validation
            last_name=data["last_name"].strip().upper(),
            first_names=data["first_names"].strip(),
            email=email,
            phone=data.get("phone", ""),
            site=jc.site,
            org_unit=jc.org_unit,
            status=Agent.Status.PENDING,
        )
        ensure_badge_key(agent)
        agent.save()
        User.objects.create_user(
            email,
            data["password"],
            company=company,
            email=email,
            display_name=agent.full_name,
            roles=[Role.AGENT],
            agent=agent,
        )
        jc.uses += 1
        jc.save(update_fields=["uses"])
        record(
            "agent.joined",
            agent,
            actor=None,
            request=request,
            after={
                "code": jc.code,
                "email": email,
                "org_unit": jc.org_unit.name if jc.org_unit else None,
            },
        )
        by_domain = bool(jc.email_domain) and email.endswith("@" + jc.email_domain)
        if by_domain:
            token = link_code()
            cache.set(
                CONFIRM_KEY + token,
                {"c": str(company.id), "a": str(agent.id)},
                CONFIRM_SECONDS,
            )
            link = f"{settings.FRONTEND_URL}/rejoindre/confirmer/{token}"
            _mail("confirm", email, company=company.legal_name, name=agent.full_name, link=link)
            return Joined("confirm_email", email, jc.org_unit)
        _tell_administrators(agent)
    return Joined("pending", email, jc.org_unit)


def _signed_link(token: str) -> dict[str, str]:
    """Links sent before the short ones: the signed content is in the address itself."""
    try:
        data: dict[str, str] = signing.loads(token, salt=CONFIRM_SALT, max_age=CONFIRM_SECONDS)
    except signing.BadSignature as exc:
        raise DomainError(
            "Ce lien de confirmation est invalide ou expiré.", code="join_link_invalid"
        ) from exc
    return data


def confirm_email(token: str, *, request: Any = None) -> tuple[Agent, dict[str, str]]:
    data = cache.get(CONFIRM_KEY + token.strip()) or _signed_link(token.strip())
    company = Company.objects.filter(id=data["c"]).first()
    if company is None or not company.is_active:
        raise DomainError(
            "Ce lien de confirmation est invalide ou expiré.", code="join_link_invalid"
        )
    with tenant_context(company.id), transaction.atomic():
        agent = Agent.objects.filter(id=data["a"]).first()
        if agent is None:
            raise DomainError("Ce lien de confirmation est invalide.", code="join_link_invalid")
        unit = unit_fields(agent.org_unit)  # read here: RLS hides it outside the company
        if agent.status != Agent.Status.PENDING:
            return agent, unit  # already validated: the link stays harmless
        try:
            lifecycle.check_limit(company, "agents")
        except DomainError:
            _tell_administrators(agent)  # offer full: an administrator decides
            return agent, unit
        agent.status = Agent.Status.ACTIVE
        agent.save(update_fields=["status"])
        record("agent.join_approved", agent, actor=None, request=request, after={"by": "domain"})
    return agent, unit


def approve(agent: Agent, data: dict[str, Any], *, actor: Any, request: Any = None) -> Agent:
    if agent.status != Agent.Status.PENDING:
        raise DomainError("Cet agent n'est pas en attente.", code="not_pending", status_code=409)
    company = Company.objects.get(id=agent.company_id)
    lifecycle.check_limit(company, "agents")  # RG-24: validation takes a slot
    number = (data.get("employee_number") or "").strip() or agent.employee_number
    if number.startswith("ADH-"):  # joined before automatic numbers
        number = next_employee_number()
    if Agent.objects.filter(employee_number=number).exclude(id=agent.id).exists():
        raise DomainError(f"Le matricule « {number} » est déjà utilisé.", code="duplicate_number")
    agent.employee_number = number
    for field in ("site", "schedule", "org_unit", "job_title"):
        if field in data:  # left out: what the join link gave is kept
            setattr(agent, field, data[field])
    agent.status = Agent.Status.ACTIVE
    agent.save()
    record("agent.join_approved", agent, actor=actor, request=request, after={"by": "admin"})
    if agent.email:
        _mail("approved", agent.email, company=company.legal_name, name=agent.full_name)
    return agent


def reject(agent: Agent, *, actor: Any, request: Any = None) -> Agent:
    if agent.status != Agent.Status.PENDING:
        raise DomainError("Cet agent n'est pas en attente.", code="not_pending", status_code=409)
    agent.status = Agent.Status.INACTIVE
    agent.save(update_fields=["status"])
    User.objects.filter(agent=agent).update(is_active=False)  # no access, history kept
    record("agent.join_rejected", agent, actor=actor, request=request)
    return agent


def _tell_administrators(agent: Agent) -> None:
    from apps.notifications.models import Notification
    from apps.notifications.services import administrators, notify

    unit = agent.org_unit
    notify(
        administrators(),
        Notification.Kind.JOIN,
        f"Adhésion à valider : {agent.full_name}",
        (f"{unit.get_kind_display()} : {unit.name}. " if unit else "")
        + "Attribuez-lui un matricule, un site et un horaire, ou refusez l'adhésion.",
        "/app/adhesions",
        email=True,
    )


def _mail(kind: str, email: str, **context: str) -> None:
    from .tasks import send_join_mail

    transaction.on_commit(lambda: send_join_mail.delay(kind, email, context))
