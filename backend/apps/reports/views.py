from typing import Any

from django.db import transaction
from django.db.models import QuerySet
from drf_spectacular.utils import extend_schema
from rest_framework import mixins, serializers, viewsets
from rest_framework.decorators import action
from rest_framework.request import Request
from rest_framework.response import Response

from apps.accounts.permissions import IsAdmin
from apps.tenancy import lifecycle
from apps.tenancy.models import Feature
from common.downloads import signed_url
from common.exceptions import DomainError
from common.request import company_of

from . import tasks
from .models import ReportJob, ReportSchedule

ReportUsers = IsAdmin
#: In every offer: the simple export, the badges, and the full export (ENF-25, reversibility).
SIMPLE_EXPORTS = {ReportJob.Kind.CHECKINS, ReportJob.Kind.BADGES, ReportJob.Kind.FULL_EXPORT}


class ReportJobSerializer(serializers.ModelSerializer[ReportJob]):
    download_url = serializers.SerializerMethodField()

    class Meta:
        model = ReportJob
        fields = [
            "id",
            "kind",
            "start",
            "end",
            "org_unit",
            "agent",
            "status",
            "progress",
            "filename",
            "error",
            "download_url",
            "created_at",
            "finished_at",
            "duration_ms",
        ]
        read_only_fields = [
            "id",
            "status",
            "progress",
            "filename",
            "error",
            "download_url",
            "created_at",
            "finished_at",
            "duration_ms",
        ]

    def get_download_url(self, obj: ReportJob) -> str | None:
        if obj.status != ReportJob.Status.DONE or not obj.file:
            return None
        return signed_url(obj.file.name or "", obj.filename)

    def validate(self, attrs: dict[str, Any]) -> dict[str, Any]:
        if attrs["kind"] not in (ReportJob.Kind.BADGES, ReportJob.Kind.FULL_EXPORT):
            start, end = attrs.get("start"), attrs.get("end")
            if not start or not end or end < start:
                raise serializers.ValidationError("Indiquez une période valide.")
            if (end - start).days > 370:
                raise serializers.ValidationError("Période d'un an maximum.")
        return attrs


class ReportJobViewSet(
    mixins.ListModelMixin,
    mixins.RetrieveModelMixin,
    mixins.CreateModelMixin,
    viewsets.GenericViewSet[ReportJob],
):
    """Requesting a report starts a Celery job; the page polls its progress (EF-34 to EF-36)."""

    serializer_class = ReportJobSerializer
    permission_classes = [ReportUsers]
    queryset = ReportJob.objects.none()

    def get_queryset(self) -> QuerySet[ReportJob]:
        return ReportJob.objects.all()

    def perform_create(self, serializer: Any) -> None:
        company = company_of(self.request)
        # The simple export (check-ins CSV) and the badges are in every offer (§11.2, §11.3).
        if serializer.validated_data["kind"] == ReportJob.Kind.FULL_EXPORT and not getattr(
            self.request.user, "is_owner", False
        ):
            raise DomainError(
                "Seul l'administrateur principal exporte toutes les données.",
                code="owner_only",
                status_code=403,
            )
        if serializer.validated_data["kind"] not in SIMPLE_EXPORTS:
            lifecycle.require(company, Feature.FULL_REPORTS)
        job = serializer.save(requested_by=self.request.user)
        transaction.on_commit(lambda: tasks.generate.delay(str(company.id), str(job.id)))


class ReportScheduleSerializer(serializers.ModelSerializer[ReportSchedule]):
    kinds = serializers.ListField(
        child=serializers.ChoiceField(choices=ReportJob.Kind.choices),
        allow_empty=False,
        required=False,
        help_text="Rapports joints à l'e-mail",
    )

    class Meta:
        model = ReportSchedule
        fields = [
            "id",
            "kind",
            "kinds",
            "frequency",
            "weekday",
            "day_of_month",
            "hour",
            "period",
            "recipients",
            "is_active",
            "last_sent_at",
            "next_period",
        ]
        read_only_fields = ["last_sent_at", "next_period"]
        extra_kwargs = {
            # Still accepted alone, from an installed application not updated yet.
            "kind": {"required": False},
            "weekday": {"min_value": 0, "max_value": 6},
            "day_of_month": {"min_value": 0, "max_value": 28},
            "hour": {"min_value": 0, "max_value": 23},
        }

    next_period = serializers.SerializerMethodField()

    def get_next_period(self, obj: ReportSchedule) -> str:
        """The next e-mail, as read by the administrator: its date and the period it covers."""
        from zoneinfo import ZoneInfo

        from django.utils import timezone

        from common.request import company_of

        from .tasks import next_send, period_for

        tz = ZoneInfo(company_of(self.context["request"]).timezone or "Africa/Abidjan")
        moment = next_send(obj, timezone.now().astimezone(tz))
        if moment is None:
            return "aucun envoi prévu (en pause)" if not obj.is_active else "date à venir"
        start, end = period_for(obj, moment.date())
        covered = (
            f"du {start:%d/%m/%Y} au {end:%d/%m/%Y}"
            if start != end
            else f"la journée du {start:%d/%m/%Y}"
        )
        return f"le {moment:%d/%m/%Y à %H} h, {covered}"

    def validate_kind(self, value: str) -> str:
        if value in (ReportJob.Kind.FULL_EXPORT, ReportJob.Kind.BADGES):
            raise serializers.ValidationError("Ce document ne se programme pas.")
        return value

    def validate_kinds(self, value: list[str]) -> list[str]:
        chosen = {self.validate_kind(kind) for kind in value}
        return [kind for kind in ReportJob.Kind.values if kind in chosen]

    def validate(self, attrs: dict[str, Any]) -> dict[str, Any]:
        if "kinds" in attrs:
            attrs["kind"] = attrs["kinds"][0]
        elif "kind" in attrs:
            attrs["kinds"] = [attrs["kind"]]
        elif self.instance is None:
            raise serializers.ValidationError({"kinds": "Choisissez au moins un rapport."})
        return attrs

    def to_representation(self, instance: ReportSchedule) -> dict[str, Any]:
        return {**super().to_representation(instance), "kinds": instance.report_kinds}

    def validate_recipients(self, value: Any) -> list[str]:
        from django.core.validators import validate_email

        if not isinstance(value, list) or not value:
            raise serializers.ValidationError("Au moins une adresse e-mail.")
        for email in value:
            validate_email(email)
        return value


class ReportScheduleViewSet(viewsets.ModelViewSet[ReportSchedule]):
    serializer_class = ReportScheduleSerializer
    permission_classes = [ReportUsers]
    queryset = ReportSchedule.objects.none()

    def get_queryset(self) -> QuerySet[ReportSchedule]:
        return ReportSchedule.objects.all()

    @extend_schema(operation_id="report_schedules_send_now", request=None, responses={202: None})
    @action(detail=True, methods=["post"], url_path="send-now")
    def send_now(self, request: Request, pk: Any = None) -> Response:
        """Sends the report now to its recipients, to check the result before the date comes."""
        from .tasks import send_one

        schedule = self.get_object()
        send_one.delay(str(schedule.company_id), str(schedule.id))
        return Response(status=202)

    def perform_create(self, serializer: Any) -> None:
        lifecycle.require(company_of(self.request), Feature.SCHEDULED_REPORTS)  # EF-38
        serializer.save()
