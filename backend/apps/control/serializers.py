from typing import Any

from drf_spectacular.utils import extend_schema_field
from rest_framework import serializers

from apps.billing.models import Partner, PromoCode, WebhookEvent

from .models import (
    AlertEvent,
    AlertState,
    Announcement,
    PlatformSettings,
    SiteContent,
    SupportTicket,
    TicketMessage,
)

# --- alerts and search ---------------------------------------------------------------------


class AlertStatusSerializer(serializers.Serializer[Any]):
    key = serializers.CharField(max_length=64)
    title = serializers.CharField(max_length=300)
    status = serializers.ChoiceField(choices=AlertState.Status.choices)
    note = serializers.CharField(max_length=500, required=False, allow_blank=True, default="")


class AlertEventSerializer(serializers.ModelSerializer[AlertEvent]):
    class Meta:
        model = AlertEvent
        fields = ["id", "key", "title", "status", "note", "actor_label", "created_at"]
        read_only_fields = fields


class SearchResultSerializer(serializers.Serializer[Any]):
    kind = serializers.ChoiceField(choices=["company", "user", "invoice", "payment", "ticket"])
    id = serializers.CharField()
    label = serializers.CharField()  # type: ignore[assignment]
    detail = serializers.CharField()
    link = serializers.CharField()


# --- support -------------------------------------------------------------------------------


class TicketMessageSerializer(serializers.ModelSerializer[TicketMessage]):
    attachment_url = serializers.SerializerMethodField()

    class Meta:
        model = TicketMessage
        fields = [
            "id",
            "author_label",
            "from_team",
            "internal",
            "body",
            "attachment_url",
            "created_at",
        ]
        read_only_fields = fields

    def get_attachment_url(self, message: TicketMessage) -> str:
        return message.attachment.url if message.attachment else ""


class TicketSerializer(serializers.ModelSerializer[SupportTicket]):
    company_name = serializers.CharField(source="company.legal_name", read_only=True)
    assigned_to_label = serializers.SerializerMethodField()
    messages_count = serializers.IntegerField(read_only=True, default=0)

    class Meta:
        model = SupportTicket
        fields = [
            "id",
            "reference",
            "company_id",
            "company_name",
            "requester_label",
            "subject",
            "category",
            "priority",
            "status",
            "assigned_to",
            "assigned_to_label",
            "messages_count",
            "created_at",
            "updated_at",
            "first_response_at",
            "resolved_at",
        ]
        read_only_fields = fields

    def get_assigned_to_label(self, ticket: SupportTicket) -> str:
        user = ticket.assigned_to
        return (user.display_name or user.username) if user else ""


class TicketDetailSerializer(TicketSerializer):
    messages = serializers.SerializerMethodField()

    class Meta(TicketSerializer.Meta):
        fields = [*TicketSerializer.Meta.fields, "messages"]
        read_only_fields = fields

    @extend_schema_field(TicketMessageSerializer(many=True))
    def get_messages(self, ticket: SupportTicket) -> list[dict[str, Any]]:
        messages = ticket.messages.all()
        if not self.context.get("team"):
            messages = messages.filter(internal=False)
        return TicketMessageSerializer(messages, many=True).data  # type: ignore[return-value]


class TicketCreateSerializer(serializers.Serializer[Any]):
    subject = serializers.CharField(min_length=5, max_length=200)
    category = serializers.ChoiceField(choices=SupportTicket.Category.choices)
    priority = serializers.ChoiceField(
        choices=SupportTicket.Priority.choices, default=SupportTicket.Priority.NORMAL
    )
    body = serializers.CharField(min_length=10, max_length=5000)
    attachment = serializers.FileField(required=False, allow_null=True)


class TicketReplySerializer(serializers.Serializer[Any]):
    body = serializers.CharField(min_length=2, max_length=5000)
    internal = serializers.BooleanField(default=False)
    attachment = serializers.FileField(required=False, allow_null=True)


class TicketUpdateSerializer(serializers.Serializer[Any]):
    status = serializers.ChoiceField(choices=SupportTicket.Status.choices, required=False)
    priority = serializers.ChoiceField(choices=SupportTicket.Priority.choices, required=False)
    assigned_to = serializers.UUIDField(required=False, allow_null=True)


# --- announcements -------------------------------------------------------------------------


class AnnouncementSerializer(serializers.ModelSerializer[Announcement]):
    class Meta:
        model = Announcement
        fields = [
            "id",
            "title",
            "body",
            "level",
            "audience",
            "audience_value",
            "in_app",
            "by_email",
            "banner",
            "banner_until",
            "created_at",
            "sent_at",
            "companies_reached",
            "recipients",
        ]
        read_only_fields = ["id", "created_at", "sent_at", "companies_reached", "recipients"]


class BannerSerializer(serializers.ModelSerializer[Announcement]):
    class Meta:
        model = Announcement
        fields = ["id", "title", "body", "level", "banner_until"]
        read_only_fields = fields


class AudienceCountSerializer(serializers.Serializer[Any]):
    companies = serializers.IntegerField()


# --- settings and site ---------------------------------------------------------------------


class PlatformSettingsSerializer(serializers.ModelSerializer[PlatformSettings]):
    renewal_reminder_days = serializers.ListField(
        child=serializers.IntegerField(min_value=1, max_value=365), max_length=6
    )

    class Meta:
        model = PlatformSettings
        fields = [
            "signup_open",
            "maintenance_mode",
            "maintenance_message",
            "renewal_reminder_days",
            "grace_days",
            "failed_payment_reminder",
            "last_restore_test_at",
            "last_restore_test_note",
            "updated_at",
        ]
        read_only_fields = ["updated_at"]
        extra_kwargs = {"grace_days": {"min_value": 0, "max_value": 90}}


class SiteContentSerializer(serializers.ModelSerializer[SiteContent]):
    has_unpublished_changes = serializers.SerializerMethodField()

    class Meta:
        model = SiteContent
        fields = [
            "key",
            "draft",
            "published",
            "published_at",
            "updated_at",
            "has_unpublished_changes",
        ]
        read_only_fields = ["key", "published", "published_at", "updated_at"]

    def get_has_unpublished_changes(self, content: SiteContent) -> bool:
        return content.draft != content.published


class PublicSiteContentSerializer(serializers.Serializer[Any]):
    key = serializers.CharField()
    content = serializers.JSONField()


# --- commercial ----------------------------------------------------------------------------


class PartnerSerializer(serializers.ModelSerializer[Partner]):
    class Meta:
        model = Partner
        fields = [
            "id",
            "name",
            "contact_name",
            "email",
            "phone",
            "commission_percent",
            "is_active",
            "notes",
            "created_at",
        ]
        read_only_fields = ["id", "created_at"]


class PartnerReportSerializer(serializers.Serializer[Any]):
    partner_id = serializers.UUIDField()
    partner = serializers.CharField()
    commission_percent = serializers.DecimalField(max_digits=5, decimal_places=2)
    payments = serializers.IntegerField()
    amount_ht = serializers.IntegerField()
    commission = serializers.IntegerField()


class PromoCodeSerializer(serializers.ModelSerializer[PromoCode]):
    partner_name = serializers.CharField(source="partner.name", read_only=True, default="")
    offers = serializers.ListField(child=serializers.CharField(max_length=40), required=False)

    class Meta:
        model = PromoCode
        fields = [
            "id",
            "code",
            "description",
            "percent",
            "valid_from",
            "valid_until",
            "max_uses",
            "uses",
            "offers",
            "partner",
            "partner_name",
            "is_active",
            "created_at",
        ]
        read_only_fields = ["id", "uses", "created_at"]
        extra_kwargs = {"percent": {"min_value": 1, "max_value": 100}}

    def validate_code(self, value: str) -> str:
        code = value.strip().upper()
        if not code.replace("-", "").isalnum():
            raise serializers.ValidationError("Lettres, chiffres et tirets seulement.")
        return code


class WebhookEventSerializer(serializers.ModelSerializer[WebhookEvent]):
    payment_reference = serializers.CharField(
        source="payment.reference", read_only=True, default=""
    )

    class Meta:
        model = WebhookEvent
        fields = [
            "id",
            "provider",
            "outcome",
            "status",
            "reference",
            "payment_reference",
            "detail",
            "received_at",
        ]
        read_only_fields = fields


# --- technical ------------------------------------------------------------------------------


class MinuteSerializer(serializers.Serializer[Any]):
    minute = serializers.IntegerField()
    requests = serializers.IntegerField()
    errors_4xx = serializers.IntegerField()
    errors_5xx = serializers.IntegerField()
    mean_ms = serializers.IntegerField()


class RequestsSerializer(serializers.Serializer[Any]):
    requests = serializers.IntegerField()
    requests_per_minute = serializers.FloatField()
    errors_4xx = serializers.IntegerField()
    errors_5xx = serializers.IntegerField()
    mean_ms = serializers.IntegerField()
    series = MinuteSerializer(many=True)


class DatabaseSerializer(serializers.Serializer[Any]):
    size_bytes = serializers.IntegerField()
    connections = serializers.IntegerField()
    active = serializers.IntegerField()


class QueueSerializer(serializers.Serializer[Any]):
    ok = serializers.BooleanField()
    waiting = serializers.IntegerField(allow_null=True)


class DiskSerializer(serializers.Serializer[Any]):
    total_bytes = serializers.IntegerField()
    used_bytes = serializers.IntegerField()
    free_bytes = serializers.IntegerField()
    used_pct = serializers.FloatField()


class TaskRunSerializer(serializers.Serializer[Any]):
    name = serializers.CharField()
    task = serializers.CharField()
    last_run_at = serializers.DateTimeField(allow_null=True)
    enabled = serializers.BooleanField()


class MonitoringSerializer(serializers.Serializer[Any]):
    checked_at = serializers.DateTimeField()
    version = serializers.CharField(allow_blank=True)
    requests = RequestsSerializer()
    database = DatabaseSerializer()
    queue = QueueSerializer()
    disk = DiskSerializer()
    tasks = TaskRunSerializer(many=True)


class BackupFileSerializer(serializers.Serializer[Any]):
    name = serializers.CharField()
    size_bytes = serializers.IntegerField()
    created_at = serializers.DateTimeField()


class BackupsSerializer(serializers.Serializer[Any]):
    folder_visible = serializers.BooleanField()
    location = serializers.CharField()
    keep_days = serializers.IntegerField()
    last = BackupFileSerializer(allow_null=True)
    fresh = serializers.BooleanField()
    files = BackupFileSerializer(many=True)
    last_restore_test_at = serializers.DateField(allow_null=True)
    last_restore_test_note = serializers.CharField(allow_blank=True)


class IntegrationSerializer(serializers.Serializer[Any]):
    key = serializers.CharField()
    name = serializers.CharField()
    provider = serializers.CharField()
    mode = serializers.CharField()
    configured = serializers.BooleanField()
    detail = serializers.CharField(allow_blank=True)
    webhook_url = serializers.CharField(allow_blank=True)
    webhooks_30_days = serializers.DictField(child=serializers.IntegerField())
    last_event_at = serializers.DateTimeField(allow_null=True)
    testable = serializers.BooleanField()


class TestResultSerializer(serializers.Serializer[Any]):
    ok = serializers.BooleanField()
    message = serializers.CharField()


class MethodStatsSerializer(serializers.Serializer[Any]):
    method = serializers.CharField()
    label = serializers.CharField()  # type: ignore[assignment]
    attempts = serializers.IntegerField()
    paid = serializers.IntegerField()
    failed = serializers.IntegerField()
    pending = serializers.IntegerField()
    amount_ttc = serializers.IntegerField()
    success_rate_pct = serializers.FloatField(allow_null=True)


class PaymentStatsSerializer(serializers.Serializer[Any]):
    days = serializers.IntegerField()
    attempts = serializers.IntegerField()
    paid = serializers.IntegerField()
    failed = serializers.IntegerField()
    pending = serializers.IntegerField()
    amount_ttc = serializers.IntegerField()
    amount_ht = serializers.IntegerField()
    vat = serializers.IntegerField()
    mean_confirmation_minutes = serializers.FloatField(allow_null=True)
    by_method = MethodStatsSerializer(many=True)


class RetentionMonthSerializer(serializers.Serializer[Any]):
    month = serializers.DateField()
    new_companies = serializers.IntegerField()
    lost = serializers.IntegerField()
    new_paying = serializers.IntegerField()


class SectorSerializer(serializers.Serializer[Any]):
    sector = serializers.CharField()
    companies = serializers.IntegerField()


class RetentionSerializer(serializers.Serializer[Any]):
    paying_now = serializers.IntegerField()
    lost_now = serializers.IntegerField()
    payers_ever = serializers.IntegerField()
    renewal_rate_pct = serializers.FloatField(allow_null=True)
    mean_paid_months = serializers.FloatField(allow_null=True)
    free_to_paid = serializers.IntegerField()
    by_month = RetentionMonthSerializer(many=True)
    sectors = SectorSerializer(many=True)
