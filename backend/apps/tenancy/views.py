from typing import Any

from django.db.models import QuerySet
from drf_spectacular.utils import extend_schema
from rest_framework import mixins, viewsets
from rest_framework.decorators import action
from rest_framework.permissions import AllowAny
from rest_framework.request import Request
from rest_framework.response import Response
from rest_framework.throttling import ScopedRateThrottle
from rest_framework.views import APIView

from apps.accounts.permissions import IsAdmin, IsOwner, IsPlatformAdmin
from apps.audit.services import record

from . import lifecycle, services, signup
from .models import Company, Feature, Offer, Signup, Subscription
from .serializers import (
    AssignOfferSerializer,
    CompanySerializer,
    CompanySettingsSerializer,
    LegalVersionsSerializer,
    OfferSerializer,
    OnboardingSerializer,
    PlatformStatsSerializer,
    SignupConfirmedSerializer,
    SignupConfirmSerializer,
    SignupSerializer,
    SubscriptionEventSerializer,
    SubscriptionSerializer,
    SubscriptionStateSerializer,
)


class CompanyViewSet(
    mixins.ListModelMixin,
    mixins.RetrieveModelMixin,
    mixins.UpdateModelMixin,
    viewsets.GenericViewSet[Company],
):
    """Super-admin console: companies and their status."""

    serializer_class = CompanySerializer
    permission_classes = [IsPlatformAdmin]
    search_fields = ["legal_name", "slug", "code"]
    queryset = Company.objects.all()

    @extend_schema(
        operation_id="platform_companies_onboard",
        request=OnboardingSerializer,
        responses=CompanySerializer,
    )
    @action(detail=False, methods=["post"])
    def onboard(self, request: Request) -> Response:
        payload = OnboardingSerializer(data=request.data)
        payload.is_valid(raise_exception=True)
        company = services.onboard_company(
            payload.validated_data, actor=request.user, request=request._request
        )
        return Response(CompanySerializer(company).data, status=201)

    @extend_schema(
        operation_id="platform_companies_change_offer",
        request=AssignOfferSerializer,
        responses=SubscriptionSerializer,
    )
    @action(detail=True, methods=["post"], url_path="change-offer")
    def change_offer(self, request: Request, pk: Any = None) -> Response:
        """EF-02 / EF-60: new offer, dates, trial or pioneer discount, recorded in the history."""
        payload = AssignOfferSerializer(data=request.data)
        payload.is_valid(raise_exception=True)
        v = payload.validated_data
        sub = lifecycle.assign_offer(
            self.get_object(),
            v["offer"],
            author=request.user,
            billing=v["billing"],
            start_date=v["start_date"],
            end_date=v.get("end_date"),
            trial_days=v["trial_days"],
            pioneer_discount=v["pioneer_discount"],
        )
        return Response(SubscriptionSerializer(sub).data, status=201)

    @extend_schema(
        operation_id="platform_companies_subscription_history",
        responses=SubscriptionEventSerializer(many=True),
    )
    @action(detail=True, methods=["get"], url_path="subscription-history", pagination_class=None)
    def subscription_history(self, request: Request, pk: Any = None) -> Response:
        events = self.get_object().subscription_events.select_related("author")
        return Response(SubscriptionEventSerializer(events, many=True).data)

    @extend_schema(
        operation_id="platform_companies_suspend", request=None, responses=CompanySerializer
    )
    @action(detail=True, methods=["post"])
    def suspend(self, request: Request, pk: Any = None) -> Response:
        company = services.set_status(
            self.get_object(),
            Company.Status.SUSPENDED,
            actor=request.user,
            request=request._request,
        )
        return Response(CompanySerializer(company).data)

    @extend_schema(
        operation_id="platform_companies_reactivate", request=None, responses=CompanySerializer
    )
    @action(detail=True, methods=["post"])
    def reactivate(self, request: Request, pk: Any = None) -> Response:
        company = services.set_status(
            self.get_object(), Company.Status.ACTIVE, actor=request.user, request=request._request
        )
        return Response(CompanySerializer(company).data)


class SubscriptionViewSet(viewsets.ReadOnlyModelViewSet[Subscription]):
    """Every subscription of every company; changes go through ``change-offer``."""

    serializer_class = SubscriptionSerializer
    permission_classes = [IsPlatformAdmin]
    queryset = Subscription.objects.select_related("company", "offer")

    def get_queryset(self) -> QuerySet[Subscription]:
        qs = super().get_queryset()
        company = self.request.query_params.get("company")
        return qs.filter(company_id=company) if company else qs


class PlatformStatsView(APIView):
    permission_classes = [IsPlatformAdmin]

    @extend_schema(operation_id="platform_stats", responses=PlatformStatsSerializer)
    def get(self, request: Request) -> Response:
        from datetime import timedelta

        from django.utils import timezone

        from apps.organization.models import Agent

        stats: dict[str, Any] = {
            "companies": Company.objects.count(),
            "active_companies": Company.objects.filter(status=Company.Status.ACTIVE).count(),
            # Platform scope (RLS SELECT policy) lets the editor read aggregates, never modify.
            "agents": Agent.objects.count(),
            "checkins_today": 0,
            "pending_companies": Company.objects.filter(status=Company.Status.PENDING).count(),
            "signups_last_7_days": Signup.objects.filter(
                created_at__gte=timezone.now() - timedelta(days=7)
            ).count(),
        }
        try:
            from apps.attendance.models import CheckIn

            stats["checkins_today"] = CheckIn.objects.filter(
                server_ts__date=timezone.localdate()
            ).count()
        except ImportError:  # pragma: no cover
            pass
        # Companies per effective offer and subscription state (v1.2 platform statistics).
        offers: dict[str, list[Any]] = {}
        states: dict[str, int] = {}
        for company in Company.objects.all():
            current = lifecycle.state(company)
            if current.offer is not None:
                entry = offers.setdefault(current.offer.code, [current.offer.name, 0])
                entry[1] += 1
            states[current.status] = states.get(current.status, 0) + 1
        stats["by_offer"] = [
            {"key": code, "name": name, "companies": n} for code, (name, n) in offers.items()
        ]
        stats["by_status"] = [
            {"key": s, "name": lifecycle.LABELS[s], "companies": n} for s, n in states.items()
        ]
        return Response(stats)


class CompanySettingsView(APIView):
    """GET for every member (branding), PATCH for the company administrator."""

    permission_classes = [IsAdmin]

    def get_permissions(self) -> Any:
        if self.request.method == "GET":
            from rest_framework.permissions import IsAuthenticated

            return [IsAuthenticated()]
        return super().get_permissions()

    @extend_schema(operation_id="company_settings_get", responses=CompanySettingsSerializer)
    def get(self, request: Request) -> Response:
        return Response(CompanySettingsSerializer(request._request.company).data)  # type: ignore[attr-defined]

    @extend_schema(
        operation_id="company_settings_update",
        request=CompanySettingsSerializer,
        responses=CompanySettingsSerializer,
    )
    def patch(self, request: Request) -> Response:
        company = request._request.company  # type: ignore[attr-defined]
        before = CompanySettingsSerializer(company).data
        serializer = CompanySettingsSerializer(company, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        branding = {"primary_color", "highlight_color", "logo"}
        if any(
            f in serializer.validated_data and serializer.validated_data[f] != getattr(company, f)
            for f in branding
        ):
            lifecycle.require(company, Feature.BRANDING)  # EF-43, from the Business offer
        serializer.save()
        record(
            "company.settings_updated",
            company,
            actor=request.user,
            request=request._request,
            before=before,
            after=serializer.data,
        )
        return Response(serializer.data)


class OfferViewSet(
    mixins.ListModelMixin,
    mixins.RetrieveModelMixin,
    mixins.CreateModelMixin,
    mixins.UpdateModelMixin,
    viewsets.GenericViewSet[Offer],
):
    """The catalogue, edited without a developer (EF-44). Offers are deactivated, not deleted:
    running subscriptions keep their own copy of the limits (ADR-0017)."""

    serializer_class = OfferSerializer
    permission_classes = [IsPlatformAdmin]
    queryset = Offer.objects.all()
    pagination_class = None


class PublicOffersView(APIView):
    """Published offers, for the pricing page and « Mon abonnement » (no sign-in needed)."""

    authentication_classes: list[Any] = []
    permission_classes = [AllowAny]

    @extend_schema(operation_id="offers_public", responses=OfferSerializer(many=True))
    def get(self, request: Request) -> Response:
        offers = Offer.objects.filter(published=True, is_active=True)
        return Response(OfferSerializer(offers, many=True).data)


def subscription_payload(company: Company) -> dict[str, Any]:
    current = lifecycle.state(company)
    used = lifecycle.usage(company)
    sub = current.subscription

    def blocked(resource: str) -> bool:
        limit = current.limits.get(resource)
        return limit is not None and used[resource] >= limit

    return {
        "status": current.status,
        "status_label": lifecycle.LABELS[current.status],
        "offer": OfferSerializer(current.offer).data if current.offer else None,
        "billing": sub.billing if sub else None,
        "end_date": current.end_date,
        "grace_ends_on": current.grace_ends_on,
        "trial_ends_on": current.trial_ends_on,
        "features": sorted(current.features),
        "usage": [
            {
                "resource": r,
                "used": used[r],
                "limit": current.limits.get(r),
                "blocked": blocked(r),
            }
            for r in ("agents", "sites", "admins")
        ],
        "warnings": lifecycle.warnings(company),
    }


class MySubscriptionView(APIView):
    """The company's offer, the use of its limits and its end date (EF-58, RG-24)."""

    permission_classes = [IsAdmin]

    @extend_schema(operation_id="subscription_current", responses=SubscriptionStateSerializer)
    def get(self, request: Request) -> Response:
        return Response(subscription_payload(request._request.company))  # type: ignore[attr-defined]


class MySubscriptionHistoryView(APIView):
    """Changes of offer, limits, dates and status, with their author (main administrator)."""

    permission_classes = [IsOwner]

    @extend_schema(
        operation_id="subscription_history", responses=SubscriptionEventSerializer(many=True)
    )
    def get(self, request: Request) -> Response:
        company = request._request.company  # type: ignore[attr-defined]
        events = company.subscription_events.select_related("author")
        return Response(SubscriptionEventSerializer(events, many=True).data)


# --- self sign-up (EF-50, EF-51, ADR-0018) ----------------------------------------------------


class SignupView(APIView):
    """« Créer mon entreprise »: always 202, whether the address is new or already known."""

    authentication_classes: list[Any] = []
    permission_classes = [AllowAny]
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "signup"

    @extend_schema(operation_id="signup_create", request=SignupSerializer, responses={202: None})
    def post(self, request: Request) -> Response:
        payload = SignupSerializer(data=request.data)
        payload.is_valid(raise_exception=True)
        if not payload.validated_data.get("website"):  # a filled honeypot is silently ignored
            signup.register(payload.validated_data, request=request._request)
        return Response(status=202)


class SignupConfirmView(APIView):
    authentication_classes: list[Any] = []
    permission_classes = [AllowAny]
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "auth"

    @extend_schema(
        operation_id="signup_confirm",
        request=SignupConfirmSerializer,
        responses=SignupConfirmedSerializer,
    )
    def post(self, request: Request) -> Response:
        payload = SignupConfirmSerializer(data=request.data)
        payload.is_valid(raise_exception=True)
        done = signup.confirm(payload.validated_data["token"], request=request._request)
        return Response(
            {
                "company_code": done.company.code,
                "company_name": done.company.legal_name,
                "username": done.username,
            }
        )


class LegalVersionsView(APIView):
    """Versions of the CGU and of the data processing agreement in force (ENF-24)."""

    authentication_classes: list[Any] = []
    permission_classes = [AllowAny]

    @extend_schema(operation_id="signup_legal", responses=LegalVersionsSerializer)
    def get(self, request: Request) -> Response:
        from django.conf import settings

        return Response(
            {
                "terms_version": settings.TERMS_VERSION,
                "dpa_version": settings.DPA_VERSION,
                "trial_days": settings.SIGNUP_TRIAL_DAYS,
                "signup_enabled": settings.SIGNUP_ENABLED,
            }
        )
