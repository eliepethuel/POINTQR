"""Every account of every client company, for the PointQR team (Control Center, EF-49).

Support and the super-administrator search accounts, block or unblock one and sign it out
everywhere, always with a reason written to the company's own audit log. Passwords are never
shown: a forgotten one goes through the usual reset by the company or the account holder.
"""

from typing import Any

from django.db.models import QuerySet
from drf_spectacular.utils import OpenApiParameter, extend_schema
from rest_framework import mixins, serializers, viewsets
from rest_framework.decorators import action
from rest_framework.request import Request
from rest_framework.response import Response

from apps.audit.services import record
from apps.tenancy.context import tenant_context
from common.exceptions import DomainError

from .models import User
from .permissions import IsPlatformSupport
from .recovery import end_sessions


class PlatformUserSerializer(serializers.ModelSerializer[User]):
    company_id = serializers.UUIDField(read_only=True, allow_null=True)
    company = serializers.CharField(source="company.legal_name", read_only=True, default="")
    company_code = serializers.CharField(source="company.code", read_only=True, default="")
    phone = serializers.SerializerMethodField()
    mfa_enabled = serializers.SerializerMethodField()
    avatar_url = serializers.SerializerMethodField()

    class Meta:
        model = User
        fields = [
            "id",
            "username",
            "display_name",
            "email",
            "phone",
            "company_id",
            "company",
            "company_code",
            "roles",
            "is_active",
            "mfa_enabled",
            "created_at",
            "last_login",
            "avatar_url",
        ]
        read_only_fields = fields

    def get_avatar_url(self, user: User) -> str | None:
        from .avatars import avatar_url

        return avatar_url(user)

    def get_phone(self, user: User) -> str:
        agent = getattr(user, "agent", None)
        return getattr(agent, "phone", "") or ""

    def get_mfa_enabled(self, user: User) -> bool:
        return user.id in self.context.get("with_mfa", set())


class ReasonSerializer(serializers.Serializer[Any]):
    reason = serializers.CharField(min_length=5, max_length=500)


class SessionsEndedSerializer(serializers.Serializer[Any]):
    sessions_ended = serializers.IntegerField()


class PlatformUserViewSet(mixins.ListModelMixin, viewsets.GenericViewSet[User]):
    serializer_class = PlatformUserSerializer
    permission_classes = [IsPlatformSupport]
    queryset = User.objects.none()
    search_fields = ["username", "display_name", "email", "agent__phone", "company__legal_name"]
    ordering_fields = ["company__legal_name", "display_name", "last_login", "created_at"]
    ordering = ["-created_at"]

    def get_queryset(self) -> QuerySet[User]:
        qs = (
            User.objects.filter(company__isnull=False)
            .select_related("company", "agent")
            .order_by("-created_at")
        )
        p = self.request.query_params
        if p.get("company"):
            qs = qs.filter(company_id=p["company"])
        if p.get("role"):
            qs = qs.filter(roles__contains=[p["role"]])
        if p.get("status") == "active":
            qs = qs.filter(is_active=True)
        elif p.get("status") == "blocked":
            qs = qs.filter(is_active=False)
        elif p.get("status") == "never":
            qs = qs.filter(last_login__isnull=True)
        return qs

    def filter_queryset(self, queryset: QuerySet[User]) -> QuerySet[User]:  # type: ignore[override]
        qs = super().filter_queryset(queryset)
        # Sorted by company: each company's accounts together, by name inside.
        ordering = self.request.query_params.get("ordering", "")
        if ordering.lstrip("-") == "company__legal_name":
            qs = qs.order_by(ordering, "display_name", "username")
        return qs

    def get_serializer_context(self) -> dict[str, Any]:
        return {**super().get_serializer_context(), "with_mfa": getattr(self, "_with_mfa", set())}

    @extend_schema(
        operation_id="platform_users_list",
        parameters=[
            OpenApiParameter("company", str, required=False),
            OpenApiParameter("role", str, required=False, enum=["owner", "admin", "agent"]),
            OpenApiParameter("status", str, required=False, enum=["active", "blocked", "never"]),
        ],
    )
    def list(self, request: Request, *args: Any, **kwargs: Any) -> Response:
        page = self.paginate_queryset(self.filter_queryset(self.get_queryset()))
        users = page if page is not None else list(self.get_queryset())
        self._with_mfa = _confirmed_mfa({u.id for u in users})
        data = self.get_serializer(users, many=True).data
        return self.get_paginated_response(data) if page is not None else Response(data)

    @extend_schema(
        operation_id="platform_users_block",
        request=ReasonSerializer,
        responses=PlatformUserSerializer,
    )
    @action(detail=True, methods=["post"])
    def block(self, request: Request, pk: Any = None) -> Response:
        """Blocks the account and signs it out everywhere (compromise, departure)."""
        return self._set_active(pk, active=False)

    @extend_schema(
        operation_id="platform_users_unblock",
        request=ReasonSerializer,
        responses=PlatformUserSerializer,
    )
    @action(detail=True, methods=["post"])
    def unblock(self, request: Request, pk: Any = None) -> Response:
        return self._set_active(pk, active=True)

    @extend_schema(
        operation_id="platform_users_end_sessions",
        request=ReasonSerializer,
        responses=SessionsEndedSerializer,
    )
    @action(detail=True, methods=["post"], url_path="end-sessions")
    def end_sessions_action(self, request: Request, pk: Any = None) -> Response:
        reason = self._reason()
        user = self._target(pk)
        with tenant_context(user.company_id):
            closed = end_sessions(user)
            record(
                "platform.user_sessions_ended",
                user,
                actor=request.user,
                actor_label=_staff(request.user),
                request=request._request,
                after={"reason": reason, "sessions": closed},
            )
        return Response({"sessions_ended": closed})

    # --- helpers ---------------------------------------------------------------------------

    def _set_active(self, pk: Any, *, active: bool) -> Response:
        reason = self._reason()
        user = self._target(pk)
        if user.is_active == active:
            raise DomainError(
                "Ce compte est déjà actif." if active else "Ce compte est déjà bloqué.",
                code="unchanged",
                status_code=409,
            )
        with tenant_context(user.company_id):
            User.objects.filter(pk=user.pk).update(is_active=active)
            user.is_active = active
            if not active:
                end_sessions(user)
            record(
                "platform.user_unblocked" if active else "platform.user_blocked",
                user,
                actor=self.request.user,
                actor_label=_staff(self.request.user),
                request=self.request._request,
                before={"is_active": not active},
                after={"is_active": active, "reason": reason},
            )
        self._with_mfa = _confirmed_mfa({user.id})
        return Response(self.get_serializer(user).data)

    def _reason(self) -> str:
        payload = ReasonSerializer(data=self.request.data)
        payload.is_valid(raise_exception=True)
        return str(payload.validated_data["reason"])

    def _target(self, pk: Any) -> User:
        user = (
            User.objects.filter(company__isnull=False, pk=pk).select_related("company").first()
            if _is_uuid(pk)
            else None
        )
        if user is None:
            raise DomainError("Compte introuvable.", code="not_found", status_code=404)
        return user


def _confirmed_mfa(ids: set[Any]) -> set[Any]:
    from django_otp.plugins.otp_totp.models import TOTPDevice

    if not ids:
        return set()
    return set(
        TOTPDevice.objects.filter(user_id__in=ids, confirmed=True).values_list("user_id", flat=True)
    )


def _staff(user: Any) -> str:
    return f"Équipe PointQR — {getattr(user, 'display_name', '') or user.username}"


def _is_uuid(value: Any) -> bool:
    import uuid

    try:
        uuid.UUID(str(value))
    except ValueError:
        return False
    return True
