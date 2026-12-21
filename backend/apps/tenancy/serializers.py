import re
from datetime import date
from typing import Any
from zoneinfo import available_timezones

from drf_spectacular.utils import extend_schema_field
from rest_framework import serializers

from . import signup
from .models import Company, Feature, Offer, Subscription, SubscriptionEvent


class OfferSerializer(serializers.ModelSerializer[Offer]):
    """The catalogue (EF-44): read by everyone, written by the PointQR team."""

    features = serializers.ListField(
        child=serializers.ChoiceField(choices=Feature.choices), required=False
    )

    class Meta:
        model = Offer
        fields = [
            "id",
            "code",
            "name",
            "range",
            "description",
            "max_agents",
            "max_sites",
            "max_admins",
            "monthly_price",
            "annual_price",
            "features",
            "is_free",
            "on_quote",
            "highlighted",
            "published",
            "is_active",
            "display_order",
        ]
        read_only_fields = ["id"]


class SubscriptionSerializer(serializers.ModelSerializer[Subscription]):
    offer = OfferSerializer(read_only=True)

    class Meta:
        model = Subscription
        fields = [
            "id",
            "company",
            "offer",
            "max_agents",
            "max_sites",
            "max_admins",
            "features",
            "billing",
            "start_date",
            "end_date",
            "trial_ends_on",
            "pioneer_discount",
            "status",
            "created_at",
        ]
        read_only_fields = fields


class SubscriptionEventSerializer(serializers.ModelSerializer[SubscriptionEvent]):
    author_name = serializers.CharField(source="author.display_name", default=None, read_only=True)

    class Meta:
        model = SubscriptionEvent
        fields = ["id", "kind", "author_name", "before", "after", "created_at"]
        read_only_fields = fields


class AssignOfferSerializer(serializers.Serializer[Any]):
    """Give a company an offer (EF-02 extended in v1.2)."""

    offer = serializers.SlugRelatedField(slug_field="code", queryset=Offer.objects.all())
    billing = serializers.ChoiceField(
        choices=Subscription.Billing.choices, default=Subscription.Billing.MONTHLY
    )
    start_date = serializers.DateField(default=date.today)
    end_date = serializers.DateField(required=False, allow_null=True)
    trial_days = serializers.IntegerField(min_value=0, max_value=60, default=0)
    pioneer_discount = serializers.BooleanField(default=False)

    def validate(self, attrs: dict[str, Any]) -> dict[str, Any]:
        offer: Offer = attrs["offer"]
        if not offer.is_free and not attrs.get("end_date") and not attrs["trial_days"]:
            raise serializers.ValidationError(
                {"end_date": "Indiquez l'échéance de l'abonnement (offre payante)."}
            )
        end = attrs.get("end_date")
        if end and end < attrs["start_date"]:
            raise serializers.ValidationError({"end_date": "L'échéance précède le début."})
        return attrs


class _Limit(serializers.Serializer[Any]):
    resource = serializers.ChoiceField(choices=["agents", "sites", "admins"])
    used = serializers.IntegerField()
    limit = serializers.IntegerField(allow_null=True)
    blocked = serializers.BooleanField()


class SubscriptionStateSerializer(serializers.Serializer[Any]):
    """What the administrators see of their subscription (EF-58, RG-24)."""

    status = serializers.ChoiceField(
        choices=["trial", "active", "grace", "read_only", "none", "archived"]
    )
    status_label = serializers.CharField()
    offer = OfferSerializer(allow_null=True)
    billing = serializers.CharField(allow_null=True)
    end_date = serializers.DateField(allow_null=True)
    grace_ends_on = serializers.DateField(allow_null=True)
    trial_ends_on = serializers.DateField(allow_null=True)
    features = serializers.ListField(child=serializers.CharField())
    usage = _Limit(many=True)
    warnings = _Limit(many=True)
    mobile_money = serializers.BooleanField()
    extra_site_price = serializers.IntegerField()
    extra_agent_price = serializers.IntegerField()


def validate_timezone(value: str) -> None:
    """An unknown name would break every computation of the company's days."""
    if value not in available_timezones():
        raise serializers.ValidationError("Fuseau horaire inconnu (exemple : Africa/Abidjan).")


class CompanySerializer(serializers.ModelSerializer[Company]):
    current_subscription = serializers.SerializerMethodField()
    agent_count = serializers.IntegerField(read_only=True, required=False)

    class Meta:
        model = Company
        fields = [
            "id",
            "legal_name",
            "slug",
            "code",
            "sector",
            "country",
            "timezone",
            "contact_name",
            "contact_email",
            "contact_phone",
            "status",
            "primary_color",
            "highlight_color",
            "created_at",
            "current_subscription",
            "agent_count",
        ]
        read_only_fields = ["id", "status", "created_at", "current_subscription", "agent_count"]
        extra_kwargs = {"timezone": {"validators": [validate_timezone]}}

    @extend_schema_field(SubscriptionSerializer(allow_null=True))
    def get_current_subscription(self, obj: Company) -> dict[str, Any] | None:
        from .lifecycle import current_subscription

        sub = current_subscription(obj)
        return SubscriptionSerializer(sub).data if sub else None

    def to_internal_value(self, data: Any) -> Any:
        """The code is typed by agents and kiosks: stored upper case, before its validators."""
        if hasattr(data, "copy") and isinstance(data.get("code"), str):
            code = data.get("code").strip().upper()
            data = data.copy()  # a QueryDict copy is mutable
            data["code"] = code
        return super().to_internal_value(data)


#: Fields the PointQR team may change on a company (status and offer have their own actions).
EDITABLE_COMPANY_FIELDS = (
    "legal_name",
    "slug",
    "code",
    "sector",
    "country",
    "timezone",
    "contact_name",
    "contact_email",
    "contact_phone",
    "primary_color",
    "highlight_color",
)


class CompanyDeleteSerializer(serializers.Serializer[Any]):
    #: Typed again by the operator, as a confirmation.
    confirm_code = serializers.CharField(max_length=12)
    reason = serializers.CharField(max_length=500)


class CompanyDeletionPreviewSerializer(serializers.Serializer[Any]):
    accounts = serializers.IntegerField()
    agents = serializers.IntegerField()
    sites = serializers.IntegerField()
    kiosks = serializers.IntegerField()
    checkins = serializers.IntegerField()
    invoices_kept = serializers.IntegerField()
    deletable = serializers.BooleanField()
    blocked_reason = serializers.CharField(allow_blank=True)


class CompanyDeletedSerializer(CompanyDeletionPreviewSerializer):
    id = serializers.UUIDField()
    legal_name = serializers.CharField()
    code = serializers.CharField()
    rows = serializers.IntegerField()


HEX_COLOR = re.compile(r"^#[0-9A-Fa-f]{6}$")


class CompanySettingsSerializer(serializers.ModelSerializer[Company]):
    """What a company administrator may change (EF-43 branding, rules defaults)."""

    class Meta:
        model = Company
        fields = [
            "id",
            "legal_name",
            "slug",
            "code",
            "timezone",
            "primary_color",
            "highlight_color",
            "logo",
            "default_radius_m",
            "wifi_check_enabled",
            "break_checkins_enabled",
            "scan_reminders_enabled",
            "retention_checkins_years",
            "retention_gps_months",
            "setup_completed",
        ]
        read_only_fields = ["id", "slug", "code"]
        extra_kwargs = {"timezone": {"validators": [validate_timezone]}}

    #: EF-04: false until the main administrator finishes or skips the setup assistant.
    setup_completed = serializers.BooleanField(required=False)

    def to_representation(self, instance: Company) -> dict[str, Any]:
        data = super().to_representation(instance)
        data["setup_completed"] = instance.setup_completed_at is not None
        return data

    def update(self, instance: Company, validated_data: dict[str, Any]) -> Company:
        done = validated_data.pop("setup_completed", None)
        if done is not None:
            from django.utils import timezone

            instance.setup_completed_at = timezone.now() if done else None
        return super().update(instance, validated_data)

    def validate_primary_color(self, value: str) -> str:
        if not HEX_COLOR.match(value):
            raise serializers.ValidationError("Couleur hexadécimale attendue (#RRGGBB).")
        return value.upper()

    validate_highlight_color = validate_primary_color


class SignupSerializer(serializers.Serializer[Any]):
    """EF-50: what a visitor fills in on « Créer mon entreprise »."""

    legal_name = serializers.CharField(max_length=200)
    sector = serializers.CharField(max_length=120, required=False, allow_blank=True)
    country = serializers.ChoiceField(choices=sorted(signup.TIMEZONES), default="CI")
    phone = serializers.CharField(max_length=32)
    company_email = serializers.EmailField(required=False, allow_blank=True)
    #: Kept for the clients of the first version; ``expected_agents`` replaces it.
    size = serializers.ChoiceField(choices=Company.Size.choices, required=False)
    offer_range = serializers.ChoiceField(choices=Offer.Range.choices, default=Offer.Range.GENERAL)
    expected_agents = serializers.IntegerField(min_value=1, max_value=100_000)
    full_name = serializers.CharField(max_length=120)
    email = serializers.EmailField()
    password = serializers.CharField(write_only=True, min_length=10, max_length=128)
    accept_terms = serializers.BooleanField()
    accept_dpa = serializers.BooleanField()
    #: Honeypot: hidden from people, filled in by naive robots (ENF-11).
    website = serializers.CharField(required=False, allow_blank=True)

    def validate(self, attrs: dict[str, Any]) -> dict[str, Any]:
        if not attrs.get("accept_terms") or not attrs.get("accept_dpa"):
            raise serializers.ValidationError(
                "Acceptez les CGU et le contrat de traitement des données pour continuer."
            )
        return attrs


class SignupConfirmSerializer(serializers.Serializer[Any]):
    token = serializers.CharField(max_length=200)


class SignupConfirmedSerializer(serializers.Serializer[Any]):
    company_code = serializers.CharField()
    company_name = serializers.CharField()
    username = serializers.CharField()


class LegalVersionsSerializer(serializers.Serializer[Any]):
    terms_version = serializers.CharField()
    dpa_version = serializers.CharField()
    trial_days = serializers.IntegerField()
    signup_enabled = serializers.BooleanField()


class OnboardingSerializer(serializers.Serializer[Any]):
    """Super-admin creates a company, its subscription and first administrator (EF-01, EF-02)."""

    legal_name = serializers.CharField(max_length=200)
    slug = serializers.SlugField(max_length=63)
    code = serializers.RegexField(r"^[A-Z0-9]{4,12}$")
    sector = serializers.CharField(max_length=120, required=False, allow_blank=True)
    timezone = serializers.CharField(
        max_length=64, default="Africa/Abidjan", validators=[validate_timezone]
    )
    contact_name = serializers.CharField(max_length=120, required=False, allow_blank=True)
    contact_email = serializers.EmailField(required=False, allow_blank=True)
    offer = serializers.SlugRelatedField(
        slug_field="code", queryset=Offer.objects.filter(is_active=True), default=None
    )
    billing = serializers.ChoiceField(
        choices=Subscription.Billing.choices, default=Subscription.Billing.MONTHLY
    )
    start_date = serializers.DateField(default=date.today)
    end_date = serializers.DateField(required=False, allow_null=True)
    trial_days = serializers.IntegerField(min_value=0, max_value=60, default=0)
    pioneer_discount = serializers.BooleanField(default=False)
    admin_username = serializers.CharField(max_length=150)
    admin_password = serializers.CharField(min_length=10, write_only=True)
    admin_email = serializers.EmailField(required=False, allow_blank=True)

    def validate_slug(self, value: str) -> str:
        if Company.objects.filter(slug=value).exists():
            raise serializers.ValidationError("Sous-domaine déjà utilisé.")
        return value

    def validate_code(self, value: str) -> str:
        if Company.objects.filter(code=value).exists():
            raise serializers.ValidationError("Code déjà utilisé.")
        return value


class _CountSerializer(serializers.Serializer[Any]):
    key = serializers.CharField()
    name = serializers.CharField()
    companies = serializers.IntegerField()


class PlatformStatsSerializer(serializers.Serializer[Any]):
    companies = serializers.IntegerField()
    active_companies = serializers.IntegerField()
    agents = serializers.IntegerField()
    checkins_today = serializers.IntegerField()
    pending_companies = serializers.IntegerField(help_text="Inscriptions à confirmer.")
    signups_last_7_days = serializers.IntegerField()
    by_offer = _CountSerializer(many=True)
    by_status = _CountSerializer(many=True)


# --- PointQR team console (EF-46 to EF-49, ADR-0020) ---------------------------------------


class GrantSerializer(serializers.Serializer[Any]):
    """EF-47: a grace (new last day) and/or a temporary capacity until a date."""

    reason = serializers.CharField(min_length=10, max_length=300)
    grace_until = serializers.DateField(required=False, allow_null=True)
    bonus_agents = serializers.IntegerField(min_value=0, max_value=10000, default=0)
    bonus_sites = serializers.IntegerField(min_value=0, max_value=500, default=0)
    bonus_until = serializers.DateField(required=False, allow_null=True)

    def validate(self, attrs: dict[str, Any]) -> dict[str, Any]:
        if not attrs.get("grace_until") and not attrs.get("bonus_until"):
            raise serializers.ValidationError("Indiquez une grâce ou une capacité temporaire.")
        if attrs.get("bonus_until") and not (attrs["bonus_agents"] or attrs["bonus_sites"]):
            raise serializers.ValidationError("Indiquez des agents ou des sites en plus.")
        return attrs


class ChangeOwnerSerializer(serializers.Serializer[Any]):
    user = serializers.UUIDField()
    reason = serializers.CharField(min_length=10, max_length=300)


class UnlockSerializer(serializers.Serializer[Any]):
    username = serializers.CharField(max_length=150)


class SupportAccessRequestSerializer(serializers.Serializer[Any]):
    reason = serializers.CharField(min_length=10, max_length=300)
    minutes = serializers.IntegerField(min_value=5, max_value=60, default=30)


class SupportAccessOpenedSerializer(serializers.Serializer[Any]):
    id = serializers.UUIDField()
    token = serializers.CharField()
    expires_at = serializers.DateTimeField()
    company_code = serializers.CharField()


class _OverviewAdmin(serializers.Serializer[Any]):
    id = serializers.UUIDField()
    name = serializers.CharField()
    username = serializers.CharField()
    email = serializers.CharField(allow_blank=True)
    owner = serializers.BooleanField()
    is_active = serializers.BooleanField()
    last_login = serializers.DateTimeField(allow_null=True)


class _OverviewCounts(serializers.Serializer[Any]):
    total = serializers.IntegerField(required=False)
    active = serializers.IntegerField()
    agents_with_account = serializers.IntegerField(required=False)
    pending = serializers.IntegerField(required=False)
    inactive = serializers.IntegerField(required=False)


class _OverviewSignup(serializers.Serializer[Any]):
    email = serializers.CharField()
    created_at = serializers.DateTimeField()
    confirmed_at = serializers.DateTimeField(allow_null=True)
    terms_version = serializers.CharField()
    dpa_version = serializers.CharField()


class _OverviewSupport(serializers.Serializer[Any]):
    id = serializers.UUIDField()
    staff = serializers.CharField()
    reason = serializers.CharField()
    started_at = serializers.DateTimeField()
    expires_at = serializers.DateTimeField()
    ended_at = serializers.DateTimeField(allow_null=True)


class CompanyOverviewSerializer(serializers.Serializer[Any]):
    company = CompanySerializer()
    subscription = SubscriptionStateSerializer()
    administrators = _OverviewAdmin(many=True)
    accounts = _OverviewCounts()
    agents = _OverviewCounts()
    sites = serializers.IntegerField()
    kiosks = serializers.IntegerField()
    signup = _OverviewSignup(allow_null=True)
    support_accesses = _OverviewSupport(many=True)
    events = SubscriptionEventSerializer(many=True)


class RenewalSerializer(serializers.Serializer[Any]):
    company_id = serializers.UUIDField()
    company = serializers.CharField()
    offer = serializers.CharField()
    end_date = serializers.DateField()
    days_left = serializers.IntegerField()
    status = serializers.CharField()


# --- PointQR Control Center (super-admin overview) -----------------------------------------


class ControlKpisSerializer(serializers.Serializer[Any]):
    companies = serializers.IntegerField()
    active_companies = serializers.IntegerField()
    pending_companies = serializers.IntegerField()
    suspended_companies = serializers.IntegerField()
    archived_companies = serializers.IntegerField()
    users = serializers.IntegerField()
    active_users = serializers.IntegerField()
    agents = serializers.IntegerField()
    paying_subscriptions = serializers.IntegerField()
    trials = serializers.IntegerField()
    expired_subscriptions = serializers.IntegerField()
    checkins_today = serializers.IntegerField()


class ControlMonthSignupsSerializer(serializers.Serializer[Any]):
    month = serializers.DateField()
    companies = serializers.IntegerField()


class ControlMonthRevenueSerializer(serializers.Serializer[Any]):
    month = serializers.DateField()
    amount_ht = serializers.IntegerField()
    amount_ttc = serializers.IntegerField()
    payments = serializers.IntegerField()


class ControlFinanceSerializer(serializers.Serializer[Any]):
    revenue_month_ht = serializers.IntegerField()
    revenue_month_ttc = serializers.IntegerField()
    revenue_growth_pct = serializers.FloatField(allow_null=True)
    revenue_year_ht = serializers.IntegerField()
    pending_payments = serializers.IntegerField()
    pending_amount_ttc = serializers.IntegerField()
    paid_last_30_days = serializers.IntegerField()
    failed_last_30_days = serializers.IntegerField()
    success_rate_pct = serializers.FloatField(allow_null=True)
    revenue_by_month = ControlMonthRevenueSerializer(many=True)


class ControlHealthSerializer(serializers.Serializer[Any]):
    key = serializers.CharField()
    name = serializers.CharField()
    ok = serializers.BooleanField()


class ControlEventSerializer(serializers.Serializer[Any]):
    at = serializers.DateTimeField()
    kind = serializers.ChoiceField(choices=["company", "subscription", "payment"])
    label = serializers.CharField()  # type: ignore[assignment]
    level = serializers.ChoiceField(choices=["info", "warning", "danger"])
    company_id = serializers.UUIDField(allow_null=True)
    company = serializers.CharField()


class ControlAlertSerializer(serializers.Serializer[Any]):
    key = serializers.CharField()
    level = serializers.ChoiceField(choices=["info", "warning", "danger"])
    title = serializers.CharField()
    detail = serializers.CharField()
    link = serializers.CharField(allow_blank=True)
    status = serializers.ChoiceField(choices=["new", "in_progress", "resolved", "ignored"])
    note = serializers.CharField(allow_blank=True)
    handled_by = serializers.CharField(allow_blank=True)


class ControlOverviewSerializer(serializers.Serializer[Any]):
    generated_at = serializers.DateTimeField()
    kpis = ControlKpisSerializer()
    signups_by_month = ControlMonthSignupsSerializer(many=True)
    subscriptions_by_status = _CountSerializer(many=True)
    health = ControlHealthSerializer(many=True)
    finance = ControlFinanceSerializer(allow_null=True)
    activity = ControlEventSerializer(many=True)
    alerts = ControlAlertSerializer(many=True)
