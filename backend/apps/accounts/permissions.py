"""Role-based permissions (ADR-0016). MFA is required for administrators (ENF-09)."""

import time
from typing import Any

from rest_framework.permissions import SAFE_METHODS, BasePermission
from rest_framework.request import Request
from rest_framework.views import APIView

from .models import MFA_REQUIRED_ROLES, PlatformRole, Role


def _claims(request: Request) -> dict[str, Any]:
    token = request.auth
    return dict(token.payload) if token is not None and hasattr(token, "payload") else {}


def mfa_verified(request: Request) -> bool:
    """Second factor done, or a new administrator still within the enrolment delay."""
    claims = _claims(request)
    grace = claims.get("mfa_grace")
    return bool(claims.get("mfa")) or (isinstance(grace, int) and time.time() < grace)


class HasRole(BasePermission):
    """Grant access when the user holds one of ``roles``; ``read_roles`` may only read."""

    roles: frozenset[str] = frozenset()
    read_roles: frozenset[str] = frozenset()
    message = "Votre rôle ne permet pas cette action."

    def has_permission(self, request: Request, view: APIView) -> bool:
        user = request.user
        if not user or not user.is_authenticated:
            return False
        if getattr(user, "is_superadmin", False):
            # EF-48: a support access reads the client's space like an administrator, nothing more.
            return (
                support_access_id(request) is not None
                and request.method in SAFE_METHODS
                and bool(self.roles & {Role.OWNER, Role.ADMIN})
            )
        held = set(user.roles)
        allowed = held & self.roles
        if not allowed and request.method in SAFE_METHODS:
            allowed = held & self.read_roles
        if not allowed:
            return False
        # Privileged roles must have completed the second factor.
        return not (allowed <= MFA_REQUIRED_ROLES and not mfa_verified(request))


def role_permission(*roles: str, read: tuple[str, ...] = ()) -> type[HasRole]:
    return type(
        "HasRole_" + "_".join(roles),
        (HasRole,),
        {"roles": frozenset(roles), "read_roles": frozenset(read)},
    )


#: The main administrator only: subscription, other administrators, role transfer (ADR-0016).
IsOwner = role_permission(Role.OWNER)
#: Any administrator, main or secondary: settings, agents, validations, reports.
IsAdmin = role_permission(Role.OWNER, Role.ADMIN)


def support_access_id(request: Request) -> str | None:
    """The support access a token was issued for (EF-48), if any."""
    value = _claims(request).get("support_access")
    return str(value) if value else None


class PlatformPermission(BasePermission):
    """PointQR team accounts, by editor role (EF-49, ADR-0020); never inside a support token."""

    platform_roles: frozenset[str] = frozenset()
    message = "Réservé à l'équipe PointQR."

    def has_permission(self, request: Request, view: APIView) -> bool:
        user = request.user
        return bool(
            user
            and user.is_authenticated
            and getattr(user, "is_superadmin", False)
            and getattr(user, "platform_role", "") in self.platform_roles
            and support_access_id(request) is None
            and mfa_verified(request)
        )


def platform_permission(*roles: str) -> type[PlatformPermission]:
    return type(
        "Platform_" + "_".join(roles), (PlatformPermission,), {"platform_roles": frozenset(roles)}
    )


#: Offers, prices, company status, subscriptions, ownership changes, team accounts.
IsPlatformAdmin = platform_permission(PlatformRole.SUPERADMIN)
#: Unlock an account, resend a link, open a support access.
IsPlatformSupport = platform_permission(PlatformRole.SUPERADMIN, PlatformRole.SUPPORT)
#: Payments, invoices, renewals; no client data.
IsPlatformFinance = platform_permission(PlatformRole.SUPERADMIN, PlatformRole.FINANCE)
#: Infrastructure, health, integrations, backups, incidents.
IsPlatformTech = platform_permission(PlatformRole.SUPERADMIN, PlatformRole.TECH)
#: Reads the audit trail and the reports, changes nothing.
IsPlatformAudit = platform_permission(PlatformRole.SUPERADMIN, PlatformRole.AUDITOR)
#: Any team member: the list of companies and the global figures.
IsPlatformStaff = platform_permission(*PlatformRole.values)
