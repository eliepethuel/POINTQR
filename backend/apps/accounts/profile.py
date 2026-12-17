"""« Paramètres » of the signed-in person: their name and contact details (``/api/v1/auth/profile/``).

An agent edits their first names, last name, phone and contact e-mail (the agent record and the
account change together); any other account edits its displayed name and e-mail. The sign-in
identifier, the employee number, the job, site and unit stay with the administrators. The avatar
is shown (initials) but cannot be changed yet.
"""

from typing import Any

from django.db import transaction
from drf_spectacular.utils import extend_schema
from rest_framework import serializers
from rest_framework.request import Request
from rest_framework.response import Response
from rest_framework.throttling import ScopedRateThrottle
from rest_framework.views import APIView

from apps.audit.services import record
from common.exceptions import DomainError

from .avatars import avatar_url
from .models import User
from .permissions import support_access_id


def initials(name: str) -> str:
    return "".join(p[0].upper() for p in name.split()[:2] if p) or "?"


class ProfileSerializer(serializers.Serializer[Any]):
    username = serializers.CharField(read_only=True)
    is_agent = serializers.BooleanField(read_only=True)
    initials = serializers.CharField(read_only=True)
    display_name = serializers.CharField(max_length=200, required=False, allow_blank=True)
    first_names = serializers.CharField(max_length=150, required=False)
    last_name = serializers.CharField(max_length=100, required=False)
    phone = serializers.CharField(max_length=32, required=False, allow_blank=True)
    email = serializers.EmailField(required=False, allow_blank=True)
    employee_number = serializers.CharField(read_only=True, allow_null=True)
    job_title = serializers.CharField(read_only=True, allow_null=True)
    site_name = serializers.CharField(read_only=True, allow_null=True)
    org_unit_name = serializers.CharField(read_only=True, allow_null=True)
    platform_role = serializers.CharField(read_only=True, allow_blank=True)
    mfa_enabled = serializers.BooleanField(read_only=True)
    last_login = serializers.DateTimeField(read_only=True, allow_null=True)
    avatar_url = serializers.CharField(read_only=True, allow_null=True)

    def validate_first_names(self, value: str) -> str:
        if not value.strip():
            raise serializers.ValidationError("Le prénom est obligatoire.")
        return value.strip()

    def validate_last_name(self, value: str) -> str:
        if not value.strip():
            raise serializers.ValidationError("Le nom est obligatoire.")
        return value.strip()


def profile_of(user: User) -> dict[str, Any]:
    agent = getattr(user, "agent", None)
    name = agent.full_name if agent else (user.display_name or user.username)
    return {
        "username": user.username,
        "is_agent": agent is not None,
        "initials": initials(name),
        "display_name": user.display_name,
        "first_names": agent.first_names if agent else "",
        "last_name": agent.last_name if agent else "",
        "phone": agent.phone if agent else "",
        "email": (agent.email if agent and agent.email else user.email) or "",
        "employee_number": agent.employee_number if agent else None,
        "job_title": (agent.job_title or None) if agent else None,
        "site_name": agent.site.name if agent and agent.site else None,
        "org_unit_name": agent.org_unit.name if agent and agent.org_unit else None,
        "platform_role": user.platform_role,
        "mfa_enabled": _has_mfa(user),
        "last_login": user.last_login,
        "avatar_url": avatar_url(user),
    }


def _has_mfa(user: User) -> bool:
    from django_otp.plugins.otp_totp.models import TOTPDevice

    return TOTPDevice.objects.filter(user=user, confirmed=True).exists()


def update_profile(user: User, data: dict[str, Any], *, request: Any = None) -> User:
    agent = getattr(user, "agent", None)
    before = profile_of(user)
    with transaction.atomic():
        if agent is not None:
            for field in ("first_names", "last_name", "phone", "email"):
                if field in data:
                    setattr(agent, field, data[field])
            agent.save(update_fields=["first_names", "last_name", "phone", "email", "updated_at"])
            user.display_name = agent.full_name
        elif "display_name" in data:
            user.display_name = data["display_name"].strip()
        if "email" in data:
            user.email = data["email"]
        user.save(update_fields=["display_name", "email"])
    after = profile_of(user)
    changed = {k: v for k, v in after.items() if before.get(k) != v}
    if changed:
        record(
            "profile.updated",
            agent or user,
            actor=user,
            request=request,
            before={k: before[k] for k in changed},
            after=changed,
        )
    return user


class ProfileView(APIView):
    @extend_schema(operation_id="auth_profile", responses=ProfileSerializer, tags=["auth"])
    def get(self, request: Request) -> Response:
        return Response(profile_of(request.user))  # type: ignore[arg-type]

    @extend_schema(
        operation_id="auth_profile_update",
        request=ProfileSerializer,
        responses=ProfileSerializer,
        tags=["auth"],
    )
    def patch(self, request: Request) -> Response:
        if support_access_id(request):
            raise DomainError(
                "Accès support en lecture seule.", code="support_read_only", status_code=403
            )
        data = ProfileSerializer(data=request.data, partial=True)
        data.is_valid(raise_exception=True)
        user = update_profile(
            request.user,  # type: ignore[arg-type]
            dict(data.validated_data),
            request=request._request,
        )
        return Response(profile_of(user))


class ChangePasswordSerializer(serializers.Serializer[Any]):
    current_password = serializers.CharField(write_only=True)
    new_password = serializers.CharField(write_only=True, min_length=12, max_length=128)


class ChangePasswordView(APIView):
    """The signed-in person changes their password; every session ends, so sign in again."""

    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "recovery"

    @extend_schema(
        operation_id="auth_password_change",
        request=ChangePasswordSerializer,
        responses={204: None},
        tags=["auth"],
    )
    def post(self, request: Request) -> Response:
        from django.contrib.auth.password_validation import validate_password
        from django.core.exceptions import ValidationError

        from .recovery import after_new_password

        if support_access_id(request):
            raise DomainError(
                "Accès support en lecture seule.", code="support_read_only", status_code=403
            )
        data = ChangePasswordSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        user: User = request.user  # type: ignore[assignment]
        if not user.check_password(data.validated_data["current_password"]):
            raise DomainError(
                "Le mot de passe actuel est incorrect.", code="wrong_password", status_code=400
            )
        new = data.validated_data["new_password"]
        try:
            validate_password(new, user)
        except ValidationError as err:
            raise DomainError(" ".join(err.messages), code="weak_password") from err
        user.set_password(new)
        user.save(update_fields=["password"])
        after_new_password(user)
        record("auth.password_changed", user, actor=user, request=request._request)
        return Response(status=204)
