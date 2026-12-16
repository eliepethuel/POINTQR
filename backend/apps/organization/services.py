"""Organisation business rules: site keys, phone binding (RG-13) and phone changes (EF-10)."""

import hashlib
from typing import Any

from django.db import IntegrityError, transaction
from django.utils import timezone

from apps.audit.services import record
from common.crypto import encrypt, new_secret_key
from common.exceptions import DomainError

from .models import Agent, Device, DeviceChangeRequest, Site


def fingerprint_hash(raw: str) -> str:
    """Phones are identified by a hash of their installation identifier, never the raw value."""
    return hashlib.sha256(raw.strip().encode()).hexdigest()


def ensure_site_key(site: Site) -> None:
    if not site.static_qr_key:
        site.static_qr_key = encrypt(new_secret_key())


def rotate_site_qr(site: Site, *, actor: Any, request: Any = None) -> Site:
    """Reprinting the site QR (mode D) invalidates every sheet printed before (EF-56)."""
    ensure_site_key(site)
    # The version is part of the signed message: older sheets are recognised and refused.
    site.static_qr_version += 1
    site.save(update_fields=["static_qr_key", "static_qr_version", "updated_at"])
    record(
        "site.printed_qr_rotated",
        site,
        actor=actor,
        request=request,
        after={"static_qr_version": site.static_qr_version},
    )
    return site


def next_employee_number() -> str:
    """Next free number of the current company: 001, 002… (after the highest numeric one).

    Used when nobody typed one: a new agent, a member who joined with the invitation link.
    The width follows the existing numbers (0042 → 0043), three digits at least.
    """
    numeric = Agent.objects.filter(employee_number__regex=r"^[0-9]+$")
    numbers: list[str] = list(numeric.values_list("employee_number", flat=True))
    top = max((int(n) for n in numbers), default=0)
    width = max([3, *(len(n) for n in numbers)])
    candidate = top + 1
    while Agent.objects.filter(employee_number=f"{candidate:0{width}d}").exists():
        candidate += 1  # pragma: no cover - only if a padded twin exists (« 7 » and « 007 »)
    return f"{candidate:0{width}d}"


def ensure_badge_key(agent: Agent) -> None:
    if not agent.badge_key:
        agent.badge_key = encrypt(new_secret_key())


def rotate_badge(agent: Agent, *, actor: Any, request: Any = None) -> Agent:
    """Reprinting a badge invalidates the previous one (lost or lent card)."""
    # The version is part of the signed message: older cards are recognised and refused.
    agent.badge_version += 1
    agent.save(update_fields=["badge_version", "updated_at"])
    record(
        "agent.badge_rotated",
        agent,
        actor=actor,
        request=request,
        after={"badge_version": agent.badge_version},
    )
    return agent


def active_device(agent: Agent) -> Device | None:
    return agent.devices.filter(is_active=True).first()


def bind_device(agent: Agent, raw_fingerprint: str, *, model: str = "", os: str = "") -> Device:
    """First activation binds the phone. Afterwards a different phone needs HR approval."""
    digest = fingerprint_hash(raw_fingerprint)
    current = active_device(agent)
    if current is not None:
        if current.fingerprint_hash == digest:
            return current
        # One pending request per agent, for the phone that asked last.
        DeviceChangeRequest.objects.update_or_create(
            agent=agent,
            status=DeviceChangeRequest.Status.PENDING,
            defaults={"fingerprint_hash": digest, "model": model, "os": os},
        )
        raise DomainError(
            "Ce téléphone n'est pas celui lié à votre compte. Une demande de changement a été "
            "envoyée au service RH.",
            code="device_change_pending",
            status_code=409,
        )
    if Device.objects.filter(fingerprint_hash=digest, is_active=True).exclude(agent=agent).exists():
        raise DomainError(
            "Ce téléphone est déjà lié à un autre agent.", code="device_taken", status_code=409
        )
    try:
        with transaction.atomic():
            device = Device.objects.create(agent=agent, fingerprint_hash=digest, model=model, os=os)
    except IntegrityError as exc:  # concurrent activation
        raise DomainError(
            "Activation concurrente, réessayez.", code="device_conflict", status_code=409
        ) from exc
    record("device.bound", device, actor_label=agent.full_name, after={"model": model, "os": os})
    return device


def decide_device_change(
    change: DeviceChangeRequest, *, approve: bool, actor: Any, request: Any = None
) -> DeviceChangeRequest:
    if change.status != DeviceChangeRequest.Status.PENDING:
        raise DomainError("Demande déjà traitée.", code="already_decided", status_code=409)
    now = timezone.now()
    with transaction.atomic():
        if approve:
            Device.objects.filter(agent=change.agent, is_active=True).update(
                is_active=False, revoked_at=now
            )
            Device.objects.filter(fingerprint_hash=change.fingerprint_hash, is_active=True).update(
                is_active=False, revoked_at=now
            )
            Device.objects.create(
                agent=change.agent,
                fingerprint_hash=change.fingerprint_hash,
                model=change.model,
                os=change.os,
            )
        change.status = (
            DeviceChangeRequest.Status.APPROVED if approve else DeviceChangeRequest.Status.REJECTED
        )
        change.decided_by = actor
        change.decided_at = now
        change.save(update_fields=["status", "decided_by", "decided_at", "updated_at"])
    record(
        "device.change_" + ("approved" if approve else "rejected"),
        change,
        actor=actor,
        request=request,
    )
    return change


def revoke_device(device: Device, *, actor: Any, request: Any = None) -> Device:
    """Remote sign-out of a phone (ENF-10). The agent re-activates on their next phone."""
    device.is_active = False
    device.revoked_at = timezone.now()
    device.save(update_fields=["is_active", "revoked_at", "updated_at"])
    record("device.revoked", device, actor=actor, request=request)
    return device


def delete_agent(agent: Agent, *, actor: Any, request: Any = None) -> None:
    """Deletion by an administrator: the agent disappears from the whole application.

    An agent who never checked in is removed for good. One who did is archived instead: their
    check-ins are kept 5 years (append-only, legal record) but the agent is hidden from every
    list, their phone is unlinked and their number freed. In both cases the sign-in account is
    closed and its e-mail freed: the same person can create a new account.
    """
    from django.db.models.deletion import ProtectedError

    from apps.accounts.models import ADMIN_ROLES, User
    from apps.attendance.models import CheckIn

    account = User.objects.filter(agent=agent).first()
    if account is not None and any(r in ADMIN_ROLES for r in account.roles):
        raise DomainError(
            "Cet agent est aussi administrateur : retirez-lui ce rôle dans Utilisateurs d'abord.",
            code="agent_is_admin",
            status_code=409,
        )
    label = str(agent)
    record(
        "agent.deleted",
        agent,
        actor=actor,
        request=request,
        before={"matricule": agent.employee_number, "nom": label},
    )
    with transaction.atomic():
        if CheckIn.objects.filter(agent=agent).exists():
            _archive(agent)
            if account is not None:
                retire_account(account)
            return
        agent.delete()  # phones, requests, schedules and days without check-in go with it
        if account is not None:
            try:
                with transaction.atomic():
                    account.delete()
            except ProtectedError:  # named in the audit trail: kept, without any access
                account.refresh_from_db()
                retire_account(account)


def _archive(agent: Agent) -> None:
    """Hidden everywhere, no phone, number and contact details freed; the history stays."""
    suffix = f"~{agent.id.hex[:6]}"
    agent.employee_number = f"{agent.employee_number[: 32 - len(suffix)]}{suffix}"
    agent.status = Agent.Status.DELETED
    agent.email = ""
    agent.phone = ""
    agent.save(update_fields=["employee_number", "status", "email", "phone", "updated_at"])
    now = timezone.now()
    Device.objects.filter(agent=agent, is_active=True).update(is_active=False, revoked_at=now)


#: Appended to the username of a deleted agent's account, which the audit trail still names.
RETIRED_MARK = "~supprime-"


def retire_account(account: Any) -> None:
    """No access, and its username (the e-mail, the employee number) free again: the same person
    can join with the link or be invited again, a new agent can take the same number."""
    from apps.accounts.models import build_login
    from apps.tenancy.models import Company

    if RETIRED_MARK not in account.username:
        account.username = f"{account.username}{RETIRED_MARK}{account.id.hex[:8]}"
    slug = Company.objects.filter(id=account.company_id).values_list("slug", flat=True).first()
    account.login = build_login(slug, account.username)
    account.email = ""
    account.is_active = False
    account.set_unusable_password()
    account.save(update_fields=["username", "login", "email", "is_active", "password"])
