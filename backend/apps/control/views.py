"""Control Center API: what each member of the PointQR team needs, by role (EF-49).

Super-administrator: everything. Support: tickets, announcements read. Finance: payments,
partners, codes, retention, financial report. Technique: monitoring, backups, integrations.
Auditor: the trail (apps.audit) and the figures, read only. Companies only reach their own
tickets and the banners meant for them.
"""

import io
from datetime import date
from typing import Any

from django.db.models import Count, QuerySet, Sum
from django.http import HttpResponse
from django.utils import timezone
from drf_spectacular.utils import OpenApiParameter, extend_schema
from rest_framework import mixins, serializers, viewsets
from rest_framework.decorators import action
from rest_framework.parsers import FormParser, JSONParser, MultiPartParser
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.renderers import JSONRenderer
from rest_framework.request import Request
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.accounts.permissions import (
    IsAdmin,
    IsPlatformAdmin,
    IsPlatformFinance,
    IsPlatformStaff,
    IsPlatformSupport,
    IsPlatformTech,
    platform_permission,
)
from apps.audit.services import record
from apps.billing.models import Partner, Payment, PromoCode, WebhookEvent
from common.exceptions import DomainError
from common.renderers import OctetStreamRenderer
from common.request import company_of

from . import announcements, ops, support
from .models import AlertEvent, Announcement, SiteContent, SupportTicket
from .serializers import (
    AlertEventSerializer,
    AlertStatusSerializer,
    AnnouncementSerializer,
    AudienceCountSerializer,
    BackupsSerializer,
    BannerSerializer,
    IntegrationSerializer,
    MonitoringSerializer,
    PartnerReportSerializer,
    PartnerSerializer,
    PaymentStatsSerializer,
    PlatformSettingsSerializer,
    PromoCodeSerializer,
    PublicSiteContentSerializer,
    RetentionSerializer,
    SearchResultSerializer,
    SiteContentSerializer,
    TestResultSerializer,
    TicketCreateSerializer,
    TicketDetailSerializer,
    TicketReplySerializer,
    TicketSerializer,
    TicketUpdateSerializer,
    WebhookEventSerializer,
)
from .services import platform_settings, search, set_alert_status, staff_label, update_settings

IsPlatformFinanceOrAudit = platform_permission("superadmin", "finance", "auditor")
IsPlatformTechOrFinance = platform_permission("superadmin", "tech", "finance")
IsPlatformSupportOrAudit = platform_permission("superadmin", "support", "auditor")

#: Public site blocks the team may edit (anything else is refused).
SITE_KEYS = {"hero", "faq", "contact", "testimonials", "notice"}


# --- alerts and search ---------------------------------------------------------------------


class AlertStatusView(APIView):
    permission_classes = [IsPlatformStaff]

    @extend_schema(
        operation_id="platform_alert_status",
        request=AlertStatusSerializer,
        responses={204: None},
    )
    def post(self, request: Request) -> Response:
        data = AlertStatusSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        v = data.validated_data
        set_alert_status(
            v["key"], v["title"], v["status"], v["note"], actor=request.user, request=request
        )
        return Response(status=204)


class AlertHistoryView(APIView):
    permission_classes = [IsPlatformStaff]

    @extend_schema(operation_id="platform_alert_history", responses=AlertEventSerializer(many=True))
    def get(self, request: Request) -> Response:
        return Response(AlertEventSerializer(AlertEvent.objects.all()[:100], many=True).data)


class SearchView(APIView):
    permission_classes = [IsPlatformStaff]

    @extend_schema(
        operation_id="platform_search",
        parameters=[OpenApiParameter("q", str, required=True)],
        responses=SearchResultSerializer(many=True),
    )
    def get(self, request: Request) -> Response:
        role = getattr(request.user, "platform_role", "")
        term = request.query_params.get("q", "")
        results = search(term, role)
        if role in {"superadmin", "support"} and len(term.strip()) >= 2:
            for t in SupportTicket.objects.filter(reference__icontains=term.strip())[:5]:
                results.append(
                    {
                        "kind": "ticket",
                        "id": str(t.id),
                        "label": f"{t.reference} — {t.subject}",
                        "detail": t.get_status_display(),
                        "link": f"/plateforme/support?ticket={t.id}",
                    }
                )
        return Response(SearchResultSerializer(results, many=True).data)


# --- support tickets: the team -------------------------------------------------------------


class PlatformTicketViewSet(
    mixins.ListModelMixin, mixins.RetrieveModelMixin, viewsets.GenericViewSet[SupportTicket]
):
    permission_classes = [IsPlatformSupportOrAudit]
    queryset = SupportTicket.objects.none()
    search_fields = ["reference", "subject", "company__legal_name", "requester_label"]
    parser_classes = [JSONParser, MultiPartParser, FormParser]

    def get_serializer_class(self) -> Any:
        return TicketDetailSerializer if self.action == "retrieve" else TicketSerializer

    def get_serializer_context(self) -> dict[str, Any]:
        return {**super().get_serializer_context(), "team": True}

    def get_permissions(self) -> Any:
        if self.action in {"reply", "partial_update"}:
            return [IsPlatformSupport()]
        return super().get_permissions()

    def get_queryset(self) -> QuerySet[SupportTicket]:
        qs = SupportTicket.objects.select_related("company", "assigned_to").annotate(
            messages_count=Count("messages")
        )
        p = self.request.query_params
        if p.get("status") == "active":
            qs = qs.exclude(status__in=support.CLOSED)
        elif p.get("status"):
            qs = qs.filter(status=p["status"])
        for field in ("priority", "category"):
            if p.get(field):
                qs = qs.filter(**{field: p[field]})
        if p.get("company"):
            qs = qs.filter(company_id=p["company"])
        if p.get("assigned") == "me":
            qs = qs.filter(assigned_to_id=self.request.user.pk)
        elif p.get("assigned") == "none":
            qs = qs.filter(assigned_to__isnull=True)
        return qs

    @extend_schema(
        operation_id="platform_tickets_list",
        parameters=[
            OpenApiParameter("status", str),
            OpenApiParameter("priority", str),
            OpenApiParameter("category", str),
            OpenApiParameter("company", str),
            OpenApiParameter("assigned", str, enum=["me", "none"]),
        ],
    )
    def list(self, request: Request, *args: Any, **kwargs: Any) -> Response:
        return super().list(request, *args, **kwargs)

    @extend_schema(
        operation_id="platform_tickets_reply",
        request={"multipart/form-data": TicketReplySerializer},
        responses=TicketDetailSerializer,
    )
    @action(detail=True, methods=["post"])
    def reply(self, request: Request, pk: Any = None) -> Response:
        ticket = self.get_object()
        data = TicketReplySerializer(data=request.data)
        data.is_valid(raise_exception=True)
        support.team_reply(
            ticket,
            request.user,
            data.validated_data["body"],
            internal=data.validated_data["internal"],
            attachment=data.validated_data.get("attachment"),
            request=request._request,
        )
        return Response(self._detail(ticket))

    @extend_schema(
        operation_id="platform_tickets_update",
        request=TicketUpdateSerializer,
        responses=TicketDetailSerializer,
    )
    def partial_update(self, request: Request, pk: Any = None) -> Response:
        from apps.accounts.models import User

        ticket = self.get_object()
        data = TicketUpdateSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        changes = dict(data.validated_data)
        if "assigned_to" in changes:
            uid = changes["assigned_to"]
            changes["assigned_to"] = (
                User.objects.filter(id=uid, is_superadmin=True, is_active=True).first()
                if uid
                else None
            )
            if uid and changes["assigned_to"] is None:
                raise DomainError("Membre de l'équipe introuvable.", code="not_found")
        support.team_update(ticket, request.user, changes, request=request._request)
        return Response(self._detail(ticket))

    def _detail(self, ticket: SupportTicket) -> dict[str, Any]:
        fresh = self.get_queryset().get(pk=ticket.pk)
        return dict(TicketDetailSerializer(fresh, context={"team": True}).data)


# --- support tickets: the companies --------------------------------------------------------


class CompanyTicketViewSet(
    mixins.ListModelMixin,
    mixins.RetrieveModelMixin,
    mixins.CreateModelMixin,
    viewsets.GenericViewSet[SupportTicket],
):
    """« Assistance PointQR » of a company: its administrators write to the PointQR team."""

    permission_classes = [IsAdmin]
    queryset = SupportTicket.objects.none()
    parser_classes = [JSONParser, MultiPartParser, FormParser]

    def get_serializer_class(self) -> Any:
        if self.action == "retrieve":
            return TicketDetailSerializer
        if self.action == "create":
            return TicketCreateSerializer
        return TicketSerializer

    def get_queryset(self) -> QuerySet[SupportTicket]:
        return (
            SupportTicket.objects.filter(company=company_of(self.request))
            .select_related("company", "assigned_to")
            .annotate(messages_count=Count("messages"))
        )

    @extend_schema(
        operation_id="support_tickets_create",
        request={"multipart/form-data": TicketCreateSerializer},
        responses={201: TicketDetailSerializer},
    )
    def create(self, request: Request, *args: Any, **kwargs: Any) -> Response:
        data = TicketCreateSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        v = data.validated_data
        ticket = support.open_ticket(
            company_of(request),
            request.user,
            subject=v["subject"],
            category=v["category"],
            body=v["body"],
            priority=v["priority"],
            attachment=v.get("attachment"),
            request=request._request,
        )
        fresh = self.get_queryset().get(pk=ticket.pk)
        return Response(TicketDetailSerializer(fresh).data, status=201)

    @extend_schema(
        operation_id="support_tickets_reply",
        request={"multipart/form-data": TicketReplySerializer},
        responses=TicketDetailSerializer,
    )
    @action(detail=True, methods=["post"])
    def reply(self, request: Request, pk: Any = None) -> Response:
        ticket = self.get_object()
        data = TicketReplySerializer(data=request.data)
        data.is_valid(raise_exception=True)
        support.company_reply(
            ticket, request.user, data.validated_data["body"], data.validated_data.get("attachment")
        )
        return Response(TicketDetailSerializer(self.get_queryset().get(pk=ticket.pk)).data)


# --- announcements -------------------------------------------------------------------------


class AnnouncementViewSet(
    mixins.ListModelMixin,
    mixins.CreateModelMixin,
    mixins.UpdateModelMixin,
    viewsets.GenericViewSet[Announcement],
):
    serializer_class = AnnouncementSerializer
    permission_classes = [IsPlatformAdmin]
    queryset = Announcement.objects.all()

    def get_permissions(self) -> Any:
        if self.action == "list":
            return [IsPlatformStaff()]
        return super().get_permissions()

    def perform_create(self, serializer: Any) -> None:
        serializer.save(created_by=self.request.user)

    def perform_update(self, serializer: Any) -> None:
        if serializer.instance.sent_at is not None:
            raise DomainError("Une annonce envoyée ne se modifie plus.", code="already_sent")
        serializer.save()

    @extend_schema(
        operation_id="platform_announcements_send", request=None, responses=AnnouncementSerializer
    )
    @action(detail=True, methods=["post"])
    def send(self, request: Request, pk: Any = None) -> Response:
        sent = announcements.send(self.get_object(), actor=request.user, request=request._request)
        return Response(AnnouncementSerializer(sent).data)

    @extend_schema(
        operation_id="platform_announcements_audience",
        parameters=[
            OpenApiParameter("audience", str, required=True),
            OpenApiParameter("value", str, required=False),
        ],
        responses=AudienceCountSerializer,
    )
    @action(detail=False, methods=["get"])
    def audience(self, request: Request) -> Response:
        draft = Announcement(
            audience=request.query_params.get("audience", Announcement.Audience.ALL),
            audience_value=request.query_params.get("value", ""),
        )
        return Response({"companies": len(announcements.audience(draft))})


class BannersView(APIView):
    """Announcements shown as a banner in the company's application."""

    permission_classes = [IsAuthenticated]

    @extend_schema(operation_id="announcements_banners", responses=BannerSerializer(many=True))
    def get(self, request: Request) -> Response:
        company = getattr(request.user, "company_id", None)
        if company is None:
            return Response([])
        return Response(BannerSerializer(announcements.active_banners(company), many=True).data)


# --- technical ------------------------------------------------------------------------------


class MonitoringView(APIView):
    permission_classes = [IsPlatformTech]

    @extend_schema(operation_id="platform_monitoring", responses=MonitoringSerializer)
    def get(self, request: Request) -> Response:
        return Response(MonitoringSerializer(ops.monitoring()).data)


class BackupsView(APIView):
    permission_classes = [IsPlatformTech]

    @extend_schema(operation_id="platform_backups", responses=BackupsSerializer)
    def get(self, request: Request) -> Response:
        return Response(BackupsSerializer(ops.backups()).data)


class IntegrationsView(APIView):
    permission_classes = [IsPlatformTech]

    @extend_schema(operation_id="platform_integrations", responses=IntegrationSerializer(many=True))
    def get(self, request: Request) -> Response:
        return Response(IntegrationSerializer(ops.integrations(), many=True).data)


class IntegrationTestView(APIView):
    permission_classes = [IsPlatformTech]

    @extend_schema(
        operation_id="platform_integrations_test", request=None, responses=TestResultSerializer
    )
    def post(self, request: Request, key: str) -> Response:
        ok, message = ops.test_integration(key, request.user)
        record(
            "platform.integration_tested",
            None,
            actor=request.user,
            actor_label=staff_label(request.user),
            request=request,
            object_type="integration",
            object_id=key,
            after={"ok": ok, "message": message},
        )
        return Response({"ok": ok, "message": message})


class WebhookEventViewSet(mixins.ListModelMixin, viewsets.GenericViewSet[WebhookEvent]):
    serializer_class = WebhookEventSerializer
    permission_classes = [IsPlatformTechOrFinance]
    queryset = WebhookEvent.objects.select_related("payment")

    def get_queryset(self) -> QuerySet[WebhookEvent]:
        outcome = self.request.query_params.get("outcome")
        return self.queryset.filter(outcome=outcome) if outcome else self.queryset

    @extend_schema(
        operation_id="platform_webhooks_list", parameters=[OpenApiParameter("outcome", str)]
    )
    def list(self, request: Request, *args: Any, **kwargs: Any) -> Response:
        return super().list(request, *args, **kwargs)


# --- payments, partners, codes, retention, reports -----------------------------------------


class PaymentStatsView(APIView):
    permission_classes = [IsPlatformFinanceOrAudit]

    @extend_schema(
        operation_id="platform_payment_stats",
        parameters=[OpenApiParameter("days", int)],
        responses=PaymentStatsSerializer,
    )
    def get(self, request: Request) -> Response:
        days = max(1, min(int(request.query_params.get("days", 90)), 730))
        return Response(PaymentStatsSerializer(ops.payment_stats(days)).data)


class PaymentRecheckView(APIView):
    """Asks the aggregator again for a pending payment (never decides « failed » by itself)."""

    permission_classes = [IsPlatformFinance]

    @extend_schema(
        operation_id="platform_payment_recheck", request=None, responses=TestResultSerializer
    )
    def post(self, request: Request, pk: Any) -> Response:
        from apps.billing import providers

        payment = Payment.objects.filter(pk=pk).first()
        if payment is None:
            raise DomainError("Paiement introuvable.", code="not_found", status_code=404)
        before = payment.status
        try:
            payment = providers.refresh(payment)
        except DomainError as err:
            return Response({"ok": False, "message": str(err.detail)})
        record(
            "platform.payment_rechecked",
            payment,
            actor=request.user,
            actor_label=staff_label(request.user),
            request=request,
            before={"status": before},
            after={"status": payment.status},
        )
        label = payment.get_status_display()
        return Response({"ok": True, "message": f"Statut chez le prestataire : {label}."})


class PartnerViewSet(
    mixins.ListModelMixin,
    mixins.CreateModelMixin,
    mixins.UpdateModelMixin,
    viewsets.GenericViewSet[Partner],
):
    serializer_class = PartnerSerializer
    permission_classes = [IsPlatformAdmin]
    queryset = Partner.objects.all()

    def get_permissions(self) -> Any:
        if self.action in {"list", "report"}:
            return [IsPlatformFinanceOrAudit()]
        return super().get_permissions()

    @extend_schema(
        operation_id="platform_partners_report",
        parameters=[OpenApiParameter("year", int)],
        responses=PartnerReportSerializer(many=True),
    )
    @action(detail=False, methods=["get"])
    def report(self, request: Request) -> Response:
        year = int(request.query_params.get("year", timezone.localdate().year))
        rows = []
        for partner in Partner.objects.all():
            agg = Payment.objects.filter(
                status=Payment.Status.PAID, paid_at__year=year, promo_code__partner=partner
            ).aggregate(n=Count("id"), ht=Sum("amount_ht"))
            ht = agg["ht"] or 0
            rows.append(
                {
                    "partner_id": partner.id,
                    "partner": partner.name,
                    "commission_percent": partner.commission_percent,
                    "payments": agg["n"],
                    "amount_ht": ht,
                    "commission": round(ht * float(partner.commission_percent) / 100),
                }
            )
        return Response(PartnerReportSerializer(rows, many=True).data)


class PromoCodeViewSet(
    mixins.ListModelMixin,
    mixins.CreateModelMixin,
    mixins.UpdateModelMixin,
    viewsets.GenericViewSet[PromoCode],
):
    serializer_class = PromoCodeSerializer
    permission_classes = [IsPlatformAdmin]
    queryset = PromoCode.objects.select_related("partner")

    def get_permissions(self) -> Any:
        if self.action == "list":
            return [IsPlatformFinanceOrAudit()]
        return super().get_permissions()


class RetentionView(APIView):
    permission_classes = [IsPlatformFinanceOrAudit]

    @extend_schema(operation_id="platform_retention", responses=RetentionSerializer)
    def get(self, request: Request) -> Response:
        return Response(RetentionSerializer(ops.retention()).data)


class FinancialReportView(APIView):
    """The year's paid payments as an Excel workbook, for the accountant (traced)."""

    permission_classes = [IsPlatformFinanceOrAudit]
    renderer_classes = [OctetStreamRenderer, JSONRenderer]

    @extend_schema(
        operation_id="platform_financial_report",
        parameters=[OpenApiParameter("year", int)],
        responses={(200, "application/octet-stream"): bytes},
    )
    def get(self, request: Request) -> HttpResponse:
        from openpyxl import Workbook
        from openpyxl.styles import Font

        from common.spreadsheet import safe_row

        year = int(request.query_params.get("year", timezone.localdate().year))
        book = Workbook()
        sheet = book.active
        sheet.title = f"Encaissements {year}"
        sheet.append(ops.FINANCIAL_HEADER)
        for cell in sheet[1]:
            cell.font = Font(bold=True)
        rows = ops.financial_rows(year)
        for row in rows:
            sheet.append(safe_row(row))
        if rows:
            total = len(rows) + 1
            sheet.append(
                ["Total", "", "", "", "", "", ""]
                + [f"=SUM({c}2:{c}{total})" for c in "HIJKL"]
                + ["", "", f"=SUM(O2:O{total})"]
            )
        months = book.create_sheet("Par mois")
        months.append(["Mois", "Paiements", "HT", "TVA", "TTC"])
        for m in range(1, 13):
            in_month = [r for r in rows if isinstance(r[0], date) and r[0].month == m]
            months.append(
                [
                    f"{m:02d}/{year}",
                    len(in_month),
                    sum(r[9] for r in in_month),
                    sum(r[10] for r in in_month),
                    sum(r[11] for r in in_month),
                ]
            )
        buffer = io.BytesIO()
        book.save(buffer)
        record(
            "platform.financial_report_exported",
            None,
            actor=request.user,
            actor_label=staff_label(request.user),
            request=request,
            object_type="report",
            object_id=str(year),
        )
        response = HttpResponse(
            buffer.getvalue(),
            content_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        )
        response["Content-Disposition"] = f'attachment; filename="pointqr-finances-{year}.xlsx"'
        return response


# --- settings and public site --------------------------------------------------------------


class PlatformSettingsView(APIView):
    permission_classes = [IsPlatformAdmin]

    def get_permissions(self) -> Any:
        return [IsPlatformStaff()] if self.request.method == "GET" else super().get_permissions()

    @extend_schema(operation_id="platform_settings", responses=PlatformSettingsSerializer)
    def get(self, request: Request) -> Response:
        from .models import PlatformSettings

        return Response(PlatformSettingsSerializer(PlatformSettings.load()).data)

    @extend_schema(
        operation_id="platform_settings_update",
        request=PlatformSettingsSerializer,
        responses=PlatformSettingsSerializer,
    )
    def patch(self, request: Request) -> Response:
        data = PlatformSettingsSerializer(data=request.data, partial=True)
        data.is_valid(raise_exception=True)
        saved = update_settings(dict(data.validated_data), actor=request.user, request=request)
        return Response(PlatformSettingsSerializer(saved).data)


class SiteContentViewSet(
    mixins.ListModelMixin, mixins.RetrieveModelMixin, viewsets.GenericViewSet[SiteContent]
):
    """Blocks of the public site: edit the draft, then publish (CMS)."""

    serializer_class = SiteContentSerializer
    permission_classes = [IsPlatformAdmin]
    queryset = SiteContent.objects.all()

    def get_object(self) -> SiteContent:
        key = self.kwargs["pk"]
        if key not in SITE_KEYS:
            raise DomainError("Bloc inconnu.", code="not_found", status_code=404)
        return SiteContent.objects.get_or_create(key=key)[0]

    def list(self, request: Request, *args: Any, **kwargs: Any) -> Response:
        for key in SITE_KEYS:
            SiteContent.objects.get_or_create(key=key)
        return Response(SiteContentSerializer(SiteContent.objects.order_by("key"), many=True).data)

    @extend_schema(
        operation_id="platform_site_content_save",
        request=SiteContentSerializer,
        responses=SiteContentSerializer,
    )
    @action(detail=True, methods=["put"])
    def draft(self, request: Request, pk: Any = None) -> Response:
        content = self.get_object()
        draft = request.data.get("draft") if isinstance(request.data, dict) else None
        if not isinstance(draft, dict):
            raise DomainError("Contenu invalide.", code="invalid")
        content.draft = draft
        content.updated_by_id = request.user.pk
        content.save()
        return Response(SiteContentSerializer(content).data)

    @extend_schema(
        operation_id="platform_site_content_publish", request=None, responses=SiteContentSerializer
    )
    @action(detail=True, methods=["post"])
    def publish(self, request: Request, pk: Any = None) -> Response:
        content = self.get_object()
        before = content.published
        content.published = content.draft
        content.published_at = timezone.now()
        content.updated_by_id = request.user.pk
        content.save()
        record(
            "platform.site_published",
            content,
            actor=request.user,
            actor_label=staff_label(request.user),
            request=request,
            object_type="site_content",
            object_id=content.key,
            before=before,
            after=content.published,
        )
        return Response(SiteContentSerializer(content).data)


class PublicSiteContentView(APIView):
    """What the public site shows: the published blocks only."""

    authentication_classes: list[Any] = []
    permission_classes = [AllowAny]

    @extend_schema(operation_id="site_content", responses=PublicSiteContentSerializer(many=True))
    def get(self, request: Request) -> Response:
        rows = SiteContent.objects.filter(published_at__isnull=False)
        return Response(
            PublicSiteContentSerializer(
                [{"key": r.key, "content": r.published} for r in rows], many=True
            ).data
        )


class PublicStatusView(APIView):
    """Sign-up open, maintenance in progress: read by the public pages and the application."""

    authentication_classes: list[Any] = []
    permission_classes = [AllowAny]

    class _Status(serializers.Serializer[Any]):
        signup_open = serializers.BooleanField()
        maintenance_mode = serializers.BooleanField()
        maintenance_message = serializers.CharField(allow_blank=True)

    @extend_schema(operation_id="platform_public_status", responses=_Status)
    def get(self, request: Request) -> Response:
        conf = platform_settings()
        return Response(
            {
                "signup_open": conf.signup_open,
                "maintenance_mode": conf.maintenance_mode,
                "maintenance_message": conf.maintenance_message,
            }
        )
