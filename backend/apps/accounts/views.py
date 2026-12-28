from typing import Any

from django.db.models import QuerySet
from drf_spectacular.types import OpenApiTypes
from drf_spectacular.utils import OpenApiParameter, extend_schema, extend_schema_view
from rest_framework import mixins, permissions, viewsets
from rest_framework.decorators import action
from rest_framework.request import Request
from rest_framework.response import Response
from rest_framework.throttling import ScopedRateThrottle
from rest_framework.views import APIView

from apps.audit.services import record
from apps.tenancy.models import Company
from apps.tenancy.resolver import REFRESH_COOKIE
from common.exceptions import DomainError

from . import invitations, joining, recovery, services
from .models import JoinCode, User
from .permissions import IsAdmin, IsOwner, IsPlatformAdmin, support_access_id
from .serializers import (
    ActivationInfoSerializer,
    ActivationSerializer,
    AuthResponseSerializer,
    CompanyBrandingSerializer,
    ForgotPasswordSerializer,
    JoinCodeSerializer,
    JoinConfirmedSerializer,
    JoinConfirmSerializer,
    JoinInfoSerializer,
    JoinRequestSerializer,
    JoinResultSerializer,
    LoginSerializer,
    MeSerializer,
    MfaSkipSerializer,
    MfaVerifySerializer,
    ResetLinkSerializer,
    TeamMemberSerializer,
    UserSerializer,
)
from .tokens import IssuedTokens, clear_refresh_cookie, issue_tokens, set_refresh_cookie


def _authenticated(user: User, tokens: IssuedTokens, *, sign_in: bool = True) -> Response:
    if sign_in:  # an actual sign-in, not a silent refresh: shown in the console (EF-46)
        from django.utils import timezone

        from apps.tenancy.context import tenant_context

        with tenant_context(user.company_id, platform=user.company_id is None):
            User.objects.filter(id=user.id).update(last_login=timezone.now())
    response = Response(
        {"step": "authenticated", "access": tokens.access, "user": MeSerializer(user).data}
    )
    set_refresh_cookie(response, tokens.refresh)
    return response


class AuthThrottled(APIView):
    authentication_classes: list[Any] = []
    permission_classes = [permissions.AllowAny]
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "auth"


class LoginView(AuthThrottled):
    @extend_schema(
        operation_id="auth_login",
        request=LoginSerializer,
        responses=AuthResponseSerializer,
        tags=["auth"],
    )
    def post(self, request: Request) -> Response:
        data = LoginSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        company = services.resolve_login_company(
            getattr(request._request, "company", None), data.validated_data.get("company_code", "")
        )
        outcome = services.login(
            request._request,
            company=company,
            username=data.validated_data["username"],
            password=data.validated_data["password"],
        )
        if outcome.step == "authenticated" and outcome.tokens:
            return _authenticated(outcome.user, outcome.tokens)
        body: dict[str, Any] = {"step": outcome.step, "mfa_token": outcome.mfa_token}
        if outcome.step == "mfa_setup":
            body |= {"otpauth_url": outcome.otpauth_url, "secret": outcome.secret}
            body |= outcome.extra
        return Response(body)


class ActivationView(AuthThrottled):
    """EF-09: an invited agent checks their link, then chooses a password and is signed in."""

    @extend_schema(
        operation_id="auth_activation_check",
        parameters=[
            OpenApiParameter("entreprise", str, required=True),
            OpenApiParameter("jeton", str, required=True),
        ],
        responses=ActivationInfoSerializer,
        tags=["auth"],
    )
    def get(self, request: Request) -> Response:
        company = services.resolve_login_company(None, request.query_params.get("entreprise", ""))
        if company is None:
            raise DomainError("Code entreprise manquant.", code="unknown_company", status_code=404)
        return Response(invitations.check(company, request.query_params.get("jeton", "")))

    @extend_schema(
        operation_id="auth_activate",
        request=ActivationSerializer,
        responses=AuthResponseSerializer,
        tags=["auth"],
    )
    def post(self, request: Request) -> Response:
        data = ActivationSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        company = services.resolve_login_company(None, data.validated_data["company_code"])
        if company is None:
            raise DomainError("Code entreprise manquant.", code="unknown_company", status_code=404)
        user = invitations.activate(
            company,
            data.validated_data["token"],
            data.validated_data["password"],
            request=request._request,
        )
        if user.mfa_required:  # privileged account: the usual sign-in with its second factor
            return Response({"step": "activated"})
        return _authenticated(user, issue_tokens(user, mfa=False))


class ForgotPasswordView(AuthThrottled):
    """Forgotten password: a link by e-mail. Same answer whether the account exists or not."""

    throttle_scope = "recovery"

    @extend_schema(
        operation_id="auth_forgot_password",
        request=ForgotPasswordSerializer,
        responses={202: None},
        tags=["auth"],
    )
    def post(self, request: Request) -> Response:
        data = ForgotPasswordSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        try:
            company = services.resolve_login_company(None, data.validated_data["company_code"])
        except DomainError:
            company = None  # an unknown code gets the same answer
        recovery.forgot_password(
            company, data.validated_data["identifier"], request=request._request
        )
        return Response(status=202)


class MfaVerifyView(AuthThrottled):
    @extend_schema(
        operation_id="auth_mfa_verify",
        request=MfaVerifySerializer,
        responses=AuthResponseSerializer,
        tags=["auth"],
    )
    def post(self, request: Request) -> Response:
        data = MfaVerifySerializer(data=request.data)
        data.is_valid(raise_exception=True)
        user = services.verify_mfa(
            request._request,
            mfa_token=data.validated_data["mfa_token"],
            code=data.validated_data["code"],
        )
        return _authenticated(user, issue_tokens(user, mfa=True))


class MfaSkipView(AuthThrottled):
    """« Plus tard »: a new administrator signs in without the second factor, for a few days."""

    @extend_schema(
        operation_id="auth_mfa_skip",
        request=MfaSkipSerializer,
        responses=AuthResponseSerializer,
        tags=["auth"],
    )
    def post(self, request: Request) -> Response:
        data = MfaSkipSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        user, deadline = services.skip_mfa(
            request._request, mfa_token=data.validated_data["mfa_token"]
        )
        return _authenticated(user, issue_tokens(user, mfa=False, mfa_grace=deadline))


class MfaSetupView(APIView):
    """Enables the second factor from the banner of a signed-in administrator (during the delay).

    The code is then checked by /auth/mfa/verify/, which signs in again with the second factor.
    """

    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "auth"

    @extend_schema(
        operation_id="auth_mfa_setup", request=None, responses=AuthResponseSerializer, tags=["auth"]
    )
    def post(self, request: Request) -> Response:
        if support_access_id(request):
            raise DomainError("Accès support en lecture seule.", code="read_only", status_code=403)
        outcome = services.start_mfa_setup(request.user)  # type: ignore[arg-type]
        return Response(
            {
                "step": outcome.step,
                "mfa_token": outcome.mfa_token,
                "otpauth_url": outcome.otpauth_url,
                "secret": outcome.secret,
            }
        )


class RefreshView(AuthThrottled):
    throttle_scope = "refresh"

    @extend_schema(
        operation_id="auth_refresh", request=None, responses=AuthResponseSerializer, tags=["auth"]
    )
    def post(self, request: Request) -> Response:
        user, tokens = services.rotate_refresh(request.COOKIES.get(REFRESH_COOKIE))
        return _authenticated(user, tokens, sign_in=False)


class LogoutView(AuthThrottled):
    @extend_schema(operation_id="auth_logout", request=None, responses={204: None}, tags=["auth"])
    def post(self, request: Request) -> Response:
        services.logout(request.COOKIES.get(REFRESH_COOKIE))
        response = Response(status=204)
        clear_refresh_cookie(response)
        return response


class MeView(APIView):
    @extend_schema(operation_id="auth_me", responses=MeSerializer, tags=["auth"])
    def get(self, request: Request) -> Response:
        data: dict[str, Any] = dict(MeSerializer(request.user).data)  # type: ignore[arg-type]
        access_id = support_access_id(request)
        if access_id:  # EF-48: the team member sees the client's space as a read-only admin
            from apps.tenancy.models import SupportAccess

            access = SupportAccess.objects.select_related("company").get(id=access_id)
            data = {
                **data,
                "roles": ["admin"],
                "is_superadmin": False,
                "company": CompanyBrandingSerializer(access.company).data,
                "support_ends_at": access.expires_at,
            }
        return Response(data)


class SupportEndView(APIView):
    """Closes the support access the token belongs to (EF-48)."""

    @extend_schema(
        operation_id="auth_support_end", request=None, responses={204: None}, tags=["auth"]
    )
    def post(self, request: Request) -> Response:
        from apps.tenancy.support import end_access

        access_id = support_access_id(request)
        if access_id:
            end_access(access_id, request=request._request)
        return Response(status=204)


class UserViewSet(
    mixins.ListModelMixin,
    mixins.RetrieveModelMixin,
    mixins.CreateModelMixin,
    mixins.UpdateModelMixin,
    viewsets.GenericViewSet[User],
):
    """Company accounts and roles. Deactivate instead of deleting (audit trail)."""

    serializer_class = UserSerializer
    permission_classes = [IsAdmin]
    queryset = User.objects.none()
    search_fields = ["username", "display_name", "email"]

    def get_queryset(self) -> Any:
        from apps.organization.services import RETIRED_MARK

        # A deleted agent's closed account (kept for the audit trail) is not listed any more.
        return (
            User.objects.filter(company=self.request._request.company)  # type: ignore[attr-defined]
            .exclude(username__contains=RETIRED_MARK)
            .order_by("username")
        )

    def perform_create(self, serializer: Any) -> None:
        user = serializer.save()
        record(
            "user.created",
            user,
            actor=self.request.user,
            request=self.request._request,
            after={"username": user.username, "roles": user.roles},
        )

    def perform_update(self, serializer: Any) -> None:
        before = {"roles": serializer.instance.roles, "is_active": serializer.instance.is_active}
        user = serializer.save()
        record(
            "user.updated",
            user,
            actor=self.request.user,
            request=self.request._request,
            before=before,
            after={"roles": user.roles, "is_active": user.is_active},
        )

    @extend_schema(operation_id="users_reset_password", request=None, responses=ResetLinkSerializer)
    @action(detail=True, methods=["post"], url_path="reset-password")
    def reset_password(self, request: Request, pk: Any = None) -> Response:
        """A new single-use link (24 h), e-mailed if the account has an address, else shown."""
        result = recovery.admin_reset_password(
            request.user,  # type: ignore[arg-type]
            self.get_object(),
            request=request._request,
        )
        return Response(
            ResetLinkSerializer(
                {"link": result.link, "expires_at": result.expires_at, "sent_to": result.sent_to}
            ).data
        )

    @extend_schema(operation_id="users_reset_mfa", request=None, responses={204: None})
    @action(detail=True, methods=["post"], url_path="reset-mfa", permission_classes=[IsOwner])
    def reset_mfa(self, request: Request, pk: Any = None) -> Response:
        """The main administrator removes a secondary administrator's lost authenticator."""
        target = self.get_object()
        recovery.check_can_manage(request.user, target)  # type: ignore[arg-type]
        recovery.reset_second_factor(target, actor=request.user, request=request._request)
        return Response(status=204)

    @extend_schema(operation_id="users_make_owner", request=None, responses=UserSerializer)
    @action(detail=True, methods=["post"], url_path="make-owner", permission_classes=[IsOwner])
    def make_owner(self, request: Request, pk: Any = None) -> Response:
        """Transfers the main administrator role to this account (RG-17, EF-54)."""
        target = services.transfer_ownership(
            request.user,  # type: ignore[arg-type]
            self.get_object(),
            request=request._request,
        )
        return Response(UserSerializer(target, context={"request": request}).data)


# --- joining with a collective code (EF-52, EF-53, ADR-0019) ------------------------------


class JoinView(AuthThrottled):
    throttle_scope = "join"

    @extend_schema(
        operation_id="auth_join_check",
        parameters=[
            OpenApiParameter("entreprise", str, required=True),
            OpenApiParameter("code", str, required=True),
        ],
        responses=JoinInfoSerializer,
        tags=["auth"],
    )
    def get(self, request: Request) -> Response:
        company = services.resolve_login_company(None, request.query_params.get("entreprise", ""))
        if company is None:
            raise DomainError("Code entreprise manquant.", code="unknown_company", status_code=404)
        return Response(joining.check(company, request.query_params.get("code", "")))

    @extend_schema(
        operation_id="auth_join",
        request=JoinRequestSerializer,
        responses=JoinResultSerializer,
        tags=["auth"],
    )
    def post(self, request: Request) -> Response:
        data = JoinRequestSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        v = data.validated_data
        company = services.resolve_login_company(None, v["company_code"])
        if company is None:
            raise DomainError("Code entreprise manquant.", code="unknown_company", status_code=404)
        done = joining.join(company, v["code"], v, request=request._request)
        return Response(
            {
                "state": done.state,
                "username": done.username,
                **joining.unit_fields(done.org_unit),
            },
            status=201,
        )


class JoinConfirmView(AuthThrottled):
    @extend_schema(
        operation_id="auth_join_confirm",
        request=JoinConfirmSerializer,
        responses=JoinConfirmedSerializer,
        tags=["auth"],
    )
    def post(self, request: Request) -> Response:
        data = JoinConfirmSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        agent, unit = joining.confirm_email(data.validated_data["token"], request=request._request)
        company = Company.objects.get(id=agent.company_id)
        return Response({"status": agent.status, "company_code": company.code, **unit})


@extend_schema_view(
    list=extend_schema(parameters=[OpenApiParameter("org_unit", OpenApiTypes.UUID, required=False)])
)
class JoinCodeViewSet(
    mixins.ListModelMixin,
    mixins.CreateModelMixin,
    mixins.RetrieveModelMixin,
    viewsets.GenericViewSet[JoinCode],
):
    """Collective join codes of the company (EF-52), administrators only."""

    serializer_class = JoinCodeSerializer
    permission_classes = [IsAdmin]
    queryset = JoinCode.objects.none()

    def get_queryset(self) -> QuerySet[JoinCode]:
        qs = JoinCode.objects.select_related("site", "org_unit")
        unit = self.request.query_params.get("org_unit")
        return qs.filter(org_unit_id=unit) if unit else qs

    def perform_create(self, serializer: Any) -> None:
        v = serializer.validated_data
        serializer.instance = joining.create_code(
            label=v.get("label", ""),
            days=v.get("days", 7),
            max_uses=v.get("max_uses"),
            email_domain=v.get("email_domain", ""),
            site=v.get("site"),
            org_unit=v.get("org_unit"),
            actor=self.request.user,
            request=self.request._request,
        )

    @extend_schema(operation_id="join_codes_revoke", request=None, responses=JoinCodeSerializer)
    @action(detail=True, methods=["post"])
    def revoke(self, request: Request, pk: Any = None) -> Response:
        jc = joining.revoke(self.get_object(), actor=request.user, request=request._request)
        return Response(JoinCodeSerializer(jc).data)


class TeamViewSet(
    mixins.ListModelMixin,
    mixins.CreateModelMixin,
    mixins.UpdateModelMixin,
    viewsets.GenericViewSet[User],
):
    """Accounts of the PointQR team (EF-49), managed by a super-administrator.

    Deactivate instead of deleting. A super-administrator cannot demote or deactivate
    themself, so the platform always keeps one.
    """

    serializer_class = TeamMemberSerializer
    permission_classes = [IsPlatformAdmin]
    queryset = User.objects.none()

    def get_queryset(self) -> QuerySet[User]:
        return User.objects.filter(company__isnull=True, is_superadmin=True).order_by("username")

    def perform_create(self, serializer: Any) -> None:
        v = serializer.validated_data
        if not v.get("password"):
            raise DomainError("Mot de passe provisoire obligatoire.", code="password_required")
        user = User.objects.create_superadmin(
            v["username"],
            v["password"],
            platform_role=v["platform_role"],
            display_name=v.get("display_name", ""),
            email=v.get("email", ""),
        )
        serializer.instance = user
        record(
            "platform.member_created",
            user,
            actor=self.request.user,
            request=self.request._request,
            after={"username": user.username, "role": user.platform_role},
        )

    def perform_update(self, serializer: Any) -> None:
        target = serializer.instance
        v = serializer.validated_data
        if target.id == self.request.user.id and (
            v.get("platform_role", target.platform_role) != target.platform_role
            or v.get("is_active", True) is False
        ):
            raise DomainError(
                "Vous ne pouvez pas retirer votre propre rôle de super-administrateur.",
                code="self_demotion",
            )
        password = v.pop("password", None)
        user = serializer.save()
        if password:
            user.set_password(password)
            user.save(update_fields=["password"])
        record(
            "platform.member_updated",
            user,
            actor=self.request.user,
            request=self.request._request,
            after={"role": user.platform_role, "is_active": user.is_active},
        )
