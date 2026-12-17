import json
from datetime import date
from typing import Any

from django.db.models import Q, QuerySet
from django.http import HttpResponse
from drf_spectacular.utils import OpenApiParameter, extend_schema
from rest_framework import mixins, serializers, viewsets
from rest_framework.decorators import action
from rest_framework.renderers import JSONRenderer
from rest_framework.request import Request
from rest_framework.response import Response

from apps.accounts.permissions import IsAdmin, IsPlatformAudit
from common.pagination import TimelineCursorPagination
from common.renderers import CsvRenderer

from .models import AuditLog

AuditReaders = IsAdmin


class AuditLogSerializer(serializers.ModelSerializer[AuditLog]):
    class Meta:
        model = AuditLog
        fields = [
            "id",
            "actor_label",
            "action",
            "object_type",
            "object_id",
            "object_label",
            "before",
            "after",
            "ip",
            "user_agent",
            "created_at",
        ]
        read_only_fields = fields


class AuditLogViewSet(
    mixins.ListModelMixin, mixins.RetrieveModelMixin, viewsets.GenericViewSet[AuditLog]
):
    """Read-only audit trail (EF-41): nobody can edit or delete an entry, not even the admin."""

    serializer_class = AuditLogSerializer
    permission_classes = [AuditReaders]
    pagination_class = TimelineCursorPagination
    queryset = AuditLog.objects.none()
    filter_backends: list[Any] = []

    def get_queryset(self) -> QuerySet[AuditLog]:
        qs = AuditLog.objects.all()
        p = self.request.query_params
        if p.get("action"):
            qs = qs.filter(action__startswith=p["action"])
        if p.get("object_id"):
            qs = qs.filter(object_id=p["object_id"])
        if p.get("date"):
            qs = qs.filter(created_at__date=date.fromisoformat(p["date"]))
        return qs

    @extend_schema(
        parameters=[
            OpenApiParameter("action", str),
            OpenApiParameter("object_id", str),
            OpenApiParameter("date", date),
        ]
    )
    def list(self, request: Request, *args: Any, **kwargs: Any) -> Response:
        return super().list(request, *args, **kwargs)


TEAM = "Équipe PointQR"
EXPORT_MAX = 10_000
_FILTERS = [
    OpenApiParameter("company", str),
    OpenApiParameter("scope", str, enum=["platform"]),
    OpenApiParameter("action", str),
    OpenApiParameter("q", str),
    OpenApiParameter("date", date),
    OpenApiParameter("date_from", date),
    OpenApiParameter("date_to", date),
    OpenApiParameter("actor_kind", str, enum=["team", "company", "system"]),
    OpenApiParameter("actor", str, description="Identifiant d'un compte, ou « me »."),
]


class PlatformAuditLogSerializer(AuditLogSerializer):
    company_id = serializers.UUIDField(read_only=True, allow_null=True)
    company = serializers.SerializerMethodField()

    class Meta(AuditLogSerializer.Meta):
        fields = [*AuditLogSerializer.Meta.fields, "company_id", "company"]
        read_only_fields = fields

    def get_company(self, entry: AuditLog) -> str:
        return self.context.get("names", {}).get(entry.company_id, "")


class PlatformAuditLogViewSet(mixins.ListModelMixin, viewsets.GenericViewSet[AuditLog]):
    """Super-administrator: the audit trail of the whole platform (read only, append only).

    ``scope=platform`` keeps the PointQR team's own actions (no company, or ``platform.*``).
    """

    serializer_class = PlatformAuditLogSerializer
    permission_classes = [IsPlatformAudit]
    pagination_class = TimelineCursorPagination
    queryset = AuditLog.objects.none()
    filter_backends: list[Any] = []

    def get_queryset(self) -> QuerySet[AuditLog]:
        qs = AuditLog.objects.all()
        p = self.request.query_params
        if p.get("company"):
            qs = qs.filter(company_id=p["company"])
        if p.get("scope") == "platform":
            qs = qs.filter(Q(company__isnull=True) | Q(action__startswith="platform."))
        if p.get("action"):
            qs = qs.filter(action__startswith=p["action"])
        if p.get("q"):
            term = p["q"]
            qs = qs.filter(
                Q(actor_label__icontains=term)
                | Q(object_label__icontains=term)
                | Q(action__icontains=term)
            )
        if p.get("date"):
            qs = qs.filter(created_at__date=date.fromisoformat(p["date"]))
        if p.get("date_from"):
            qs = qs.filter(created_at__date__gte=date.fromisoformat(p["date_from"]))
        if p.get("date_to"):
            qs = qs.filter(created_at__date__lte=date.fromisoformat(p["date_to"]))
        kind = p.get("actor_kind")
        if kind == "team":
            qs = qs.filter(Q(actor_user__is_superadmin=True) | Q(actor_label__startswith=TEAM))
        elif kind == "company":
            qs = qs.filter(actor_user__company__isnull=False)
        elif kind == "system":
            qs = qs.filter(actor_user__isnull=True).exclude(actor_label__startswith=TEAM)
        if p.get("actor") == "me":
            qs = qs.filter(actor_user=self.request.user)
        elif p.get("actor"):
            qs = qs.filter(actor_user_id=p["actor"])
        return qs

    @extend_schema(
        operation_id="platform_audit_export",
        parameters=_FILTERS,
        responses={(200, "text/csv"): bytes},
    )
    @action(detail=False, methods=["get"], renderer_classes=[CsvRenderer, JSONRenderer])
    def export(self, request: Request) -> HttpResponse:
        """The filtered trail as a CSV file (10 000 entries at most), itself traced."""
        import io

        from apps.tenancy.models import Company
        from common.spreadsheet import SafeWriter

        rows = list(self.get_queryset()[:EXPORT_MAX])
        names = dict(
            Company.objects.filter(id__in={r.company_id for r in rows if r.company_id}).values_list(
                "id", "legal_name"
            )
        )
        buffer = io.StringIO()
        out = SafeWriter(buffer, delimiter=";")  # no cell may start a spreadsheet formula
        out.writerow(
            ["Date (UTC)", "Entreprise", "Auteur", "Action", "Objet", "Avant", "Après", "IP"]
        )
        for r in rows:
            out.writerow(
                [
                    r.created_at.isoformat(timespec="seconds"),
                    names.get(r.company_id, "") if r.company_id else "",
                    r.actor_label,
                    r.action,
                    r.object_label or r.object_id,
                    json.dumps(r.before, ensure_ascii=False) if r.before else "",
                    json.dumps(r.after, ensure_ascii=False) if r.after else "",
                    r.ip or "",
                ]
            )
        response = HttpResponse("\ufeff" + buffer.getvalue(), content_type="text/csv")
        response["Content-Disposition"] = 'attachment; filename="journal-pointqr.csv"'
        return response

    @extend_schema(
        operation_id="platform_audit_list",
        parameters=_FILTERS,
    )
    def list(self, request: Request, *args: Any, **kwargs: Any) -> Response:
        from apps.tenancy.models import Company

        page = self.paginate_queryset(self.get_queryset())
        entries = list(page or [])
        ids = {e.company_id for e in entries if e.company_id}
        names = dict(Company.objects.filter(id__in=ids).values_list("id", "legal_name"))
        data = self.get_serializer(entries, many=True, context={"names": names}).data
        return self.get_paginated_response(data)
