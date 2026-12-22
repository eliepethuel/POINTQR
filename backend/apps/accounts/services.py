"""Authentication flows: password step, TOTP enrolment / verification, refresh rotation."""

import contextlib
import math
from dataclasses import dataclass, field
from datetime import datetime, timedelta
from typing import Literal

from axes.models import AccessAttempt
from django.conf import settings
from django.contrib.auth import authenticate
from django.core import signing
from django.http import HttpRequest
from django.utils import timezone
from django_otp.plugins.otp_totp.models import TOTPDevice
from rest_framework import status
from rest_framework_simplejwt.exceptions import TokenError
from rest_framework_simplejwt.tokens import RefreshToken

from apps.audit.services import record
from apps.tenancy.context import tenant_context
from apps.tenancy.models import Company
from common.exceptions import DomainError
from common.request import client_ip

from .models import User, build_login
from .tokens import IssuedTokens, issue_tokens, mfa_challenge, read_mfa_challenge

MFA_ISSUER = "PointQR"


@dataclass(slots=True)
class LoginOutcome:
    step: Literal["authenticated", "mfa_required", "mfa_setup"]
    user: User
    tokens: IssuedTokens | None = None
    mfa_token: str | None = None
    otpauth_url: str | None = None
    secret: str | None = None
    extra: dict[str, str] = field(default_factory=dict)


def _invalid() -> DomainError:
    return DomainError(
        "Identifiant ou mot de passe incorrect.",
        code="invalid_credentials",
        status_code=status.HTTP_401_UNAUTHORIZED,
    )


def resolve_login_company(request_company: Company | None, company_code: str) -> Company | None:
    """Company from the sub-domain, else from the code typed on the login form (None = platform)."""
    if request_company is not None:
        return request_company
    code = company_code.strip().upper()
    if not code:
        return None
    company = Company.objects.filter(code=code).first()
    if company is None:
        raise DomainError("Code entreprise inconnu.", code="unknown_company", status_code=404)
    return company


def _wait(login_name: str, limit: int, ip: str | None = None) -> int:
    """Seconds until fewer than ``limit`` failures are left in the lockout window (0: not locked).

    Failures leave the window oldest first, AXES_COOLOFF_TIME after they happened.
    """
    now = timezone.now()
    attempts = AccessAttempt.objects.filter(
        username=login_name, attempt_time__gt=now - settings.AXES_COOLOFF_TIME
    )
    if ip is not None:
        attempts = attempts.filter(ip_address=ip)
    rows = list(
        attempts.order_by("attempt_time").values_list("attempt_time", "failures_since_start")
    )
    left = sum(failures for _, failures in rows)
    free_at = now
    for attempt_time, failures in rows:
        if left < limit:
            break
        left -= failures
        free_at = attempt_time + settings.AXES_COOLOFF_TIME
    return max(0, math.ceil((free_at - now).total_seconds()))


def _locked(wait: int) -> DomainError:
    minutes = math.ceil(wait / 60)
    delay = f"{minutes} minutes" if minutes > 1 else "moins d'une minute"
    return DomainError(
        f"Compte bloqué après trop d'échecs. Réessayez dans {delay}.",
        code="account_locked",
        status_code=status.HTTP_429_TOO_MANY_REQUESTS,
        wait=wait,
    )


def login(
    request: HttpRequest, *, company: Company | None, username: str, password: str
) -> LoginOutcome:
    if company is not None and company.status == Company.Status.PENDING:
        raise DomainError(
            "Confirmez d'abord votre adresse e-mail : ouvrez le lien reçu après l'inscription.",
            code="company_pending",
            status_code=403,
        )
    if company is not None and not company.can_sign_in:
        raise DomainError(
            "Cette entreprise est suspendue.", code="company_suspended", status_code=403
        )

    login_name = build_login(company.slug if company else None, username)
    outcome: LoginOutcome | None = None
    # Super-admin lookup needs the platform scope; company users are looked up inside their tenant.
    # Errors are raised *after* the block so the failed-attempt counter (django-axes) is committed.
    with tenant_context(company.id if company else None, platform=company is None):
        # django-axes locks one address after 5 failures; the account limit stops guessing from
        # many addresses (ENF-11).
        wait = _wait(login_name, settings.ACCOUNT_FAILURE_LIMIT)
        locked = wait > 0
        user = None if locked else authenticate(request, username=login_name, password=password)
        locked = locked or bool(getattr(request, "axes_locked_out", False))
        if locked:
            own = _wait(login_name, settings.AXES_FAILURE_LIMIT, client_ip(request))
            wait = max(wait, own, 1)
        valid = (
            isinstance(user, User)
            and user.is_active
            and (company is not None or user.is_superadmin)
        )
        if valid and not locked and isinstance(user, User):
            outcome = _second_step(request, user)

    if locked:
        raise _locked(wait)
    if outcome is None:
        raise _invalid()
    return outcome


def mfa_grace_until(user: User) -> datetime | None:
    """Until when a new company administrator may sign in without the second factor.

    MFA_GRACE_DAYS after the account was created, as long as no device is enrolled; never for
    the PointQR team. None: the second factor is required now (or not needed at all).
    """
    if user.company_id is None or not user.mfa_required or settings.MFA_GRACE_DAYS <= 0:
        return None
    if TOTPDevice.objects.filter(user=user, confirmed=True).exists():
        return None
    deadline: datetime = user.created_at + timedelta(days=settings.MFA_GRACE_DAYS)
    return deadline if timezone.now() < deadline else None


def _new_device(user: User) -> TOTPDevice:
    TOTPDevice.objects.filter(user=user, confirmed=False).delete()
    return TOTPDevice.objects.create(user=user, name="PointQR", confirmed=False)


def start_mfa_setup(user: User) -> LoginOutcome:
    """Enrolment asked by a signed-in administrator (during the delay): confirmed by verify_mfa."""
    if not user.mfa_required:
        raise DomainError("Ce compte n'utilise pas de code à 6 chiffres.", code="mfa_not_needed")
    if TOTPDevice.objects.filter(user=user, confirmed=True).exists():
        raise DomainError("La double authentification est déjà activée.", code="mfa_enabled")
    device = _new_device(user)
    return LoginOutcome(
        "mfa_setup",
        user,
        mfa_token=mfa_challenge(user),
        otpauth_url=_otpauth_url(device, user),
        secret=_b32_secret(device),
    )


def skip_mfa(request: HttpRequest, *, mfa_token: str) -> tuple[User, datetime]:
    """« Plus tard » on the enrolment screen: signed in without the second factor, for now."""
    data = _read_challenge(mfa_token)
    company_id = data.get("cid") or None
    with tenant_context(company_id, platform=company_id is None):
        user = User.objects.filter(id=data["uid"], is_active=True).first()
        deadline = mfa_grace_until(user) if user is not None else None
        if user is None or deadline is None:
            raise DomainError(
                "La double authentification est obligatoire : scannez le QR code.",
                code="mfa_setup_required",
                status_code=403,
            )
        record("auth.login", user, actor=user, request=request, after={"mfa": "reporté"})
    return user, deadline


def _read_challenge(mfa_token: str) -> dict[str, str]:
    try:
        return read_mfa_challenge(mfa_token)
    except signing.BadSignature as exc:
        raise DomainError(
            "Session de vérification expirée, reconnectez-vous.",
            code="mfa_expired",
            status_code=401,
        ) from exc


def _second_step(request: HttpRequest, user: User) -> LoginOutcome:
    if not user.mfa_required:
        record("auth.login", user, actor=user, request=request)
        return LoginOutcome("authenticated", user, tokens=issue_tokens(user, mfa=False))

    if TOTPDevice.objects.filter(user=user, confirmed=True).exists():
        return LoginOutcome("mfa_required", user, mfa_token=mfa_challenge(user))

    # First privileged login: enrol a new TOTP device, confirmed by the first valid code.
    # A new company administrator may postpone it (« Plus tard ») until the end of the delay.
    outcome = start_mfa_setup(user)
    grace = mfa_grace_until(user)
    if grace is not None:
        outcome.extra["skip_until"] = grace.isoformat()
    return outcome


def _b32_secret(device: TOTPDevice) -> str:
    import base64

    return base64.b32encode(device.bin_key).decode().rstrip("=")


def _otpauth_url(device: TOTPDevice, user: User) -> str:
    from urllib.parse import quote

    label = quote(f"{MFA_ISSUER}:{user.login}")
    return (
        f"otpauth://totp/{label}?secret={_b32_secret(device)}&issuer={MFA_ISSUER}"
        f"&digits={device.digits}&period={device.step}"
    )


def verify_mfa(request: HttpRequest, *, mfa_token: str, code: str) -> User:
    data = _read_challenge(mfa_token)

    company_id = data.get("cid") or None
    verified = False
    # As for passwords, the failure counter (TOTP throttling) must be committed: raise afterwards.
    with tenant_context(company_id, platform=company_id is None):
        user = User.objects.filter(id=data["uid"], is_active=True).first()
        device = (
            TOTPDevice.objects.filter(user=user).order_by("-confirmed").first() if user else None
        )
        if user is not None and device is not None and device.verify_token(code.strip()):
            verified = True
            if not device.confirmed:
                device.confirmed = True
                device.save(update_fields=["confirmed"])
                record("auth.mfa_enrolled", user, actor=user, request=request)
            record("auth.login", user, actor=user, request=request)
    if not verified or user is None:
        raise DomainError("Code incorrect.", code="invalid_mfa_code", status_code=401)
    return user


def rotate_refresh(raw: str | None) -> tuple[User, IssuedTokens]:
    """Blacklist the presented refresh token and issue a new pair (rotation, ENF-10)."""
    if not raw:
        raise DomainError("Session expirée.", code="no_session", status_code=401)
    try:
        refresh = RefreshToken(raw)  # type: ignore[arg-type]  # also checks the blacklist
    except TokenError as exc:
        raise DomainError("Session expirée.", code="session_expired", status_code=401) from exc

    company_id = refresh.get("company_id")
    with tenant_context(company_id, platform=bool(refresh.get("platform"))):
        user = User.objects.filter(id=refresh["user_id"], is_active=True).first()
        if user is None:
            raise DomainError("Session expirée.", code="session_expired", status_code=401)
        mfa = bool(refresh.get("mfa"))
        grace = mfa_grace_until(user) if refresh.get("mfa_grace") and not mfa else None
        refresh.blacklist()
        if refresh.get("mfa_grace") and not mfa and grace is None:
            # Delay over (or second factor enrolled elsewhere): sign in again, with the code.
            raise DomainError(
                "Activez la double authentification : reconnectez-vous.",
                code="mfa_setup_required",
                status_code=401,
            )
        return user, issue_tokens(user, mfa=mfa, mfa_grace=grace)


def logout(raw: str | None) -> None:
    if not raw:
        return
    with contextlib.suppress(TokenError):
        RefreshToken(raw).blacklist()  # type: ignore[arg-type]


# --- Company roles (ADR-0016, RG-17) -------------------------------------------------------


def check_account_change(
    actor: User, target: User | None, roles: list[str], *, active: bool = True
) -> None:
    """Who may give which role. ``target`` is None for a new account.

    - the main administrator role only moves through ``transfer_ownership``;
    - naming, changing or removing a secondary administrator is for the main administrator;
    - the main administrator cannot be deactivated (transfer the role first).
    """
    from .models import Role

    before = set(target.roles) if target else set()
    after = set(roles)
    if (Role.OWNER in after) != (Role.OWNER in before):
        raise DomainError(
            "Le rôle d'administrateur principal se transfère depuis son propre compte.",
            code="owner_transfer_only",
            status_code=400,
        )
    if target is not None and target.is_owner and not active:
        raise DomainError(
            "L'administrateur principal ne peut pas être désactivé : transférez d'abord son rôle.",
            code="owner_required",
            status_code=400,
        )
    touches_admin = Role.ADMIN in before or Role.ADMIN in after
    if touches_admin and not actor.is_owner:
        raise DomainError(
            "Seul l'administrateur principal nomme ou retire les administrateurs.",
            code="owner_only",
            status_code=403,
        )
    # A new secondary administrator takes a slot of the offer (§11.1).
    was_counted = (
        Role.ADMIN in before and Role.OWNER not in before and bool(target and target.is_active)
    )
    counted = Role.ADMIN in after and Role.OWNER not in after and active
    if counted and not was_counted and actor.company is not None:
        from apps.tenancy import lifecycle

        lifecycle.check_limit(actor.company, "admins")


def transfer_ownership(actor: User, target: User, *, request: HttpRequest | None = None) -> User:
    """The main administrator hands their role over (RG-17, EF-54); they stay administrator."""
    from .models import Role

    if not actor.is_owner:
        raise DomainError(
            "Seul l'administrateur principal peut transférer son rôle.",
            code="owner_only",
            status_code=403,
        )
    if target.id == actor.id or not target.is_active or target.company_id != actor.company_id:
        raise DomainError(
            "Choisissez un autre compte actif de l'entreprise.",
            code="invalid_target",
            status_code=400,
        )
    keep_agent = [Role.AGENT] if Role.AGENT in actor.roles else []
    actor.roles = sorted({Role.ADMIN, *keep_agent})
    actor.save(update_fields=["roles"])  # free the unique « one owner » slot first
    target_agent = [Role.AGENT] if Role.AGENT in target.roles else []
    target.roles = sorted({Role.OWNER, *target_agent})
    target.save(update_fields=["roles"])
    record(
        "company.owner_transferred",
        target,
        actor=actor,
        request=request,
        before={"owner": actor.username},
        after={"owner": target.username},
    )
    return target
