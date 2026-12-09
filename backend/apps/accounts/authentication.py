"""JWT authentication bound to the tenant resolved by the middleware."""

from typing import Any

from rest_framework.request import Request
from rest_framework_simplejwt.authentication import JWTAuthentication
from rest_framework_simplejwt.exceptions import AuthenticationFailed

from .models import User


class PointQRJWTAuthentication(JWTAuthentication):
    def get_user(self, validated_token: Any) -> Any:
        if validated_token.get("support_access"):
            # EF-48: the team member's own account (no company) is a platform row.
            from apps.tenancy.context import current_company_id, tenant_context

            company = current_company_id()
            with tenant_context(None, platform=True):
                user = super().get_user(validated_token)
            if company is None:
                raise AuthenticationFailed("Accès d'assistance invalide.", code="wrong_tenant")
            return user
        return super().get_user(validated_token)

    def authenticate(self, request: Request) -> Any:
        result = super().authenticate(request)
        if result is None:
            return None
        user, token = result
        if not isinstance(user, User):
            raise AuthenticationFailed("Utilisateur inconnu.", code="user_not_found")
        company = getattr(request._request, "company", None)
        if not user.is_superadmin and (company is None or company.id != user.company_id):
            raise AuthenticationFailed("Jeton émis pour une autre entreprise.", code="wrong_tenant")
        if company is not None and not company.can_sign_in and not user.is_superadmin:
            raise AuthenticationFailed("Entreprise suspendue.", code="company_suspended")
        return user, token
