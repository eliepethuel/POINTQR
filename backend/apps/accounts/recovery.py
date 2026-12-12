"""Getting an account back: forgotten password, lost authenticator phone.

- **Forgotten password** (anyone with an e-mail on their account): a single-use link valid one
  hour, sent by e-mail. The answer never says whether the account exists.
- **Reset by an administrator**: a new link, sent by e-mail or shown as a QR code (agents without
  e-mail). Only the main administrator resets another administrator; nobody resets the main
  administrator but themselves (forgotten password) or the PointQR team.
- **Second factor**: the main administrator resets a secondary administrator's, the PointQR
  Support resets anyone's on a verified request. The next sign-in enrols a new phone.

The link is the activation link of EF-09 (``ActivationInvite``, only its SHA-256 is kept): the
page that sets the first password also sets a new one. Choosing it closes every open session.
Every step goes to the company's audit log.
"""

import secrets
from dataclasses import dataclass
from datetime import datetime, timedelta
from typing import Any

from django.conf import settings
from django.db import transaction
from django.db.models import Q
from django.utils import timezone
from django_otp.plugins.otp_totp.models import TOTPDevice

from apps.audit.services import record
from apps.tenancy.context import tenant_context
from apps.tenancy.models import Company
from common.exceptions import DomainError

from .invitations import _hash
from .models import ActivationInvite, Role, User

RESET_LINK_LIFETIME = timedelta(hours=1)
ADMIN_LINK_LIFETIME = timedelta(hours=24)
RESEND_DELAY = timedelta(minutes=2)


@dataclass(frozen=True, slots=True)
class ResetLink:
    user: User
    link: str
    expires_at: datetime
    sent_to: str


def _issue(user: User, company: Company, lifetime: timedelta, actor: Any) -> tuple[str, Any]:
    now = timezone.now()
    user.invites.filter(used_at__isnull=True, expires_at__gt=now).update(expires_at=now)
    token = secrets.token_urlsafe(24)
    invite = ActivationInvite.objects.create(
        user=user,
        token_hash=_hash(token),
        expires_at=now + lifetime,
        sent_to=user.email,
        created_by=actor if getattr(actor, "is_authenticated", False) else None,
    )
    link = f"{settings.FRONTEND_URL}/activation?entreprise={company.code}&jeton={token}"
    return link, invite


def _mail(user: User, company: Company, link: str, expires_at: datetime) -> None:
    if not user.email:
        return
    from .tasks import send_password_reset

    args = (
        user.email,
        user.display_name or user.username,
        company.legal_name,
        user.username,
        link,
        timezone.localtime(expires_at).strftime("%d/%m/%Y à %H:%M"),
    )
    transaction.on_commit(lambda: send_password_reset.delay(*args))


def forgot_password(company: Company | None, identifier: str, *, request: Any = None) -> None:
    """Sends a link if an active account with an e-mail matches; silent otherwise."""
    identifier = identifier.strip().lower()
    if company is None or not identifier or not company.can_sign_in:
        return
    with tenant_context(company.id):
        user = (
            User.objects.filter(company=company, is_active=True)
            .filter(Q(username=identifier) | Q(email__iexact=identifier))
            .exclude(email="")
            .first()
        )
        if user is None:
            return
        recent = timezone.now() - RESEND_DELAY + RESET_LINK_LIFETIME
        if user.invites.filter(used_at__isnull=True, expires_at__gt=recent).exists():
            return  # a link left less than two minutes ago: no flood of e-mails
        link, invite = _issue(user, company, RESET_LINK_LIFETIME, None)
        record("auth.password_reset_requested", user, actor=None, request=request)
        _mail(user, company, link, invite.expires_at)


def check_can_manage(actor: User, target: User) -> None:
    if target.company_id != actor.company_id:
        raise DomainError("Compte introuvable.", code="not_found", status_code=404)
    if Role.OWNER in target.roles and target.id != actor.id:
        raise DomainError(
            "Le compte de l'administrateur principal ne se réinitialise pas ici : il utilise "
            "« Mot de passe oublié » ou s'adresse à l'équipe PointQR.",
            code="owner_protected",
            status_code=403,
        )
    if target.is_admin and Role.OWNER not in actor.roles and target.id != actor.id:
        raise DomainError(
            "Seul l'administrateur principal réinitialise un autre administrateur.",
            code="owner_only",
            status_code=403,
        )


def admin_reset_password(actor: User, target: User, *, request: Any = None) -> ResetLink:
    check_can_manage(actor, target)
    if not target.is_active:
        raise DomainError("Ce compte est désactivé.", code="inactive", status_code=409)
    company = target.company
    if company is None:  # PointQR team accounts are managed with create_superadmin
        raise DomainError("Compte introuvable.", code="not_found", status_code=404)
    link, invite = _issue(target, company, ADMIN_LINK_LIFETIME, actor)
    record(
        "auth.password_reset_issued",
        target,
        actor=actor,
        request=request,
        after={"sent_to": target.email or "lien affiché"},
    )
    _mail(target, company, link, invite.expires_at)
    return ResetLink(target, link, invite.expires_at, target.email)


def reset_second_factor(
    target: User, *, actor: Any, reason: str = "", request: Any = None, actor_label: str = ""
) -> None:
    """Removes the authenticator: the next sign-in shows a new QR code to scan."""
    if not target.mfa_required:
        raise DomainError(
            "Ce compte n'utilise pas la double authentification.", code="no_mfa", status_code=409
        )
    TOTPDevice.objects.filter(user=target).delete()
    end_sessions(target)
    record(
        "auth.mfa_reset",
        target,
        actor=actor,
        actor_label=actor_label or None,
        request=request,
        after={"reason": reason} if reason else None,
    )


def end_sessions(user: User) -> int:
    """Revokes every refresh token of the account (sign out everywhere)."""
    from rest_framework_simplejwt.token_blacklist.models import BlacklistedToken, OutstandingToken

    closed = 0
    for token in OutstandingToken.objects.filter(user=user, expires_at__gt=timezone.now()):
        _, created = BlacklistedToken.objects.get_or_create(token=token)
        closed += int(created)
    return closed


def after_new_password(user: User) -> None:
    """A new password ends the other sessions and lifts a lockout (django-axes)."""
    end_sessions(user)
    from axes.utils import reset

    reset(username=user.login)
