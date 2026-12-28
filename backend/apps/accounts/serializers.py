from datetime import datetime
from typing import Any

from django.contrib.auth.password_validation import validate_password
from django.core.exceptions import ValidationError as DjangoValidationError
from drf_spectacular.utils import extend_schema_field
from rest_framework import serializers

from apps.tenancy.models import Company

from . import joining
from .models import JoinCode, Role, User


class LoginSerializer(serializers.Serializer[Any]):
    company_code = serializers.CharField(required=False, allow_blank=True, max_length=12)
    username = serializers.CharField(max_length=150)
    password = serializers.CharField(max_length=128, trim_whitespace=False)


class ActivationSerializer(serializers.Serializer[Any]):
    """First password of an invited agent (EF-09)."""

    company_code = serializers.CharField(max_length=12)
    token = serializers.CharField(max_length=128)
    password = serializers.CharField(max_length=128, trim_whitespace=False)


class ForgotPasswordSerializer(serializers.Serializer[Any]):
    company_code = serializers.CharField(max_length=12)
    identifier = serializers.CharField(max_length=254, help_text="Identifiant ou adresse e-mail.")


class ResetLinkSerializer(serializers.Serializer[Any]):
    link = serializers.CharField()
    expires_at = serializers.DateTimeField()
    sent_to = serializers.CharField(allow_blank=True)


class ResetSecondFactorSerializer(serializers.Serializer[Any]):
    user = serializers.UUIDField()
    reason = serializers.CharField(min_length=5, max_length=500)


class ActivationInfoSerializer(serializers.Serializer[Any]):
    first_name = serializers.CharField()
    username = serializers.CharField()
    company = serializers.CharField()


class MfaSkipSerializer(serializers.Serializer[Any]):
    mfa_token = serializers.CharField()


class MfaVerifySerializer(serializers.Serializer[Any]):
    mfa_token = serializers.CharField()
    code = serializers.RegexField(r"^\s*\d{6}\s*$", error_messages={"invalid": "6 chiffres."})


class CompanyBrandingSerializer(serializers.ModelSerializer[Company]):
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
            "status",
        ]
        read_only_fields = fields


class MeSerializer(serializers.ModelSerializer[User]):
    company = CompanyBrandingSerializer(read_only=True)
    roles = serializers.ListField(child=serializers.ChoiceField(choices=Role.choices))
    agent_id = serializers.UUIDField(source="agent.id", read_only=True, allow_null=True)
    mfa_enabled = serializers.SerializerMethodField()
    #: A new administrator signed in without the second factor: it must be enabled before then.
    mfa_setup_due = serializers.SerializerMethodField()
    #: Set during a support access (EF-48): the client's space is read until this time.
    support_ends_at = serializers.DateTimeField(read_only=True, allow_null=True, default=None)
    avatar_url = serializers.SerializerMethodField()

    class Meta:
        model = User
        fields = [
            "id",
            "username",
            "display_name",
            "email",
            "roles",
            "is_superadmin",
            "platform_role",
            "agent_id",
            "company",
            "mfa_enabled",
            "mfa_setup_due",
            "support_ends_at",
            "avatar_url",
        ]
        read_only_fields = fields

    @extend_schema_field(serializers.CharField(allow_null=True))
    def get_avatar_url(self, obj: User) -> str | None:
        from .avatars import avatar_url

        return avatar_url(obj)

    def get_mfa_enabled(self, obj: User) -> bool:
        from django_otp.plugins.otp_totp.models import TOTPDevice

        return TOTPDevice.objects.filter(user=obj, confirmed=True).exists()

    @extend_schema_field(serializers.DateTimeField(allow_null=True))
    def get_mfa_setup_due(self, obj: User) -> datetime | None:
        from .services import mfa_grace_until

        return mfa_grace_until(obj)


class AuthResponseSerializer(serializers.Serializer[Any]):
    """Either tokens (step=authenticated) or an MFA challenge."""

    step = serializers.ChoiceField(
        choices=["authenticated", "mfa_required", "mfa_setup", "activated"]
    )
    access = serializers.CharField(required=False)
    user = MeSerializer(required=False)
    mfa_token = serializers.CharField(required=False)
    otpauth_url = serializers.CharField(required=False)
    secret = serializers.CharField(required=False)
    #: mfa_setup of a new administrator: « Plus tard » is possible until then.
    skip_until = serializers.DateTimeField(required=False)


class UserSerializer(serializers.ModelSerializer[User]):
    """Company accounts and their roles (EF-40, ADR-0016)."""

    password = serializers.CharField(write_only=True, required=False, min_length=10)
    roles = serializers.ListField(
        child=serializers.ChoiceField(choices=Role.choices), allow_empty=False
    )

    class Meta:
        model = User
        fields = [
            "id",
            "username",
            "display_name",
            "email",
            "roles",
            "agent",
            "is_active",
            "password",
            "created_at",
        ]
        read_only_fields = ["id", "created_at"]

    def validate_roles(self, value: list[str]) -> list[str]:
        return sorted(set(value))

    def validate(self, attrs: dict[str, Any]) -> dict[str, Any]:
        from .services import check_account_change

        actor = self.context["request"].user
        target = self.instance
        roles = attrs.get("roles", target.roles if target else [])
        active = attrs.get("is_active", target.is_active if target else True)
        check_account_change(actor, target, roles, active=active)
        if target is not None and target.id != actor.id and target.is_admin:
            # Another administrator's account (password, e-mail…): the main administrator only,
            # and nobody else touches the main administrator's account.
            from .recovery import check_can_manage

            check_can_manage(actor, target)
        if attrs.get("password"):
            try:
                validate_password(attrs["password"], target)
            except DjangoValidationError as exc:
                raise serializers.ValidationError({"password": list(exc.messages)}) from exc
        return attrs

    def create(self, validated_data: dict[str, Any]) -> User:
        password = validated_data.pop("password", None)
        company = self.context["request"].company
        return User.objects.create_user(
            validated_data.pop("username"), password, company=company, **validated_data
        )

    def update(self, instance: User, validated_data: dict[str, Any]) -> User:
        password = validated_data.pop("password", None)
        validated_data.pop("username", None)
        for key, value in validated_data.items():
            setattr(instance, key, value)
        if password:
            instance.set_password(password)
        instance.save()
        if password:
            from .recovery import after_new_password

            after_new_password(instance)  # the previous sessions end with the old password
        return instance


# --- joining with a collective code (EF-52, EF-53) ---------------------------------------


class JoinCodeSerializer(serializers.ModelSerializer[JoinCode]):
    days = serializers.IntegerField(write_only=True, min_value=1, max_value=90, default=7)
    state = serializers.SerializerMethodField()
    link = serializers.SerializerMethodField()
    site_name = serializers.CharField(source="site.name", read_only=True, default="")
    org_unit_name = serializers.CharField(source="org_unit.name", read_only=True, default="")

    class Meta:
        model = JoinCode
        fields = [
            "id",
            "code",
            "label",
            "days",
            "expires_at",
            "max_uses",
            "uses",
            "email_domain",
            "site",
            "site_name",
            "org_unit",
            "org_unit_name",
            "revoked_at",
            "state",
            "link",
            "created_at",
        ]
        read_only_fields = ["id", "code", "expires_at", "uses", "revoked_at", "created_at"]

    def get_state(self, obj: JoinCode) -> str:
        return joining.state_of(obj)

    def get_link(self, obj: JoinCode) -> str:
        return joining.join_link(Company.objects.get(id=obj.company_id), obj.code)


class JoinUnitSerializer(serializers.Serializer[Any]):
    """Unit of the join link, empty for a general one."""

    org_unit = serializers.CharField(allow_blank=True)
    org_unit_kind = serializers.CharField(allow_blank=True, help_text="direction, service ou team")


class JoinInfoSerializer(JoinUnitSerializer):
    company = serializers.CharField()
    code_label = serializers.CharField(allow_blank=True)
    email_domain = serializers.CharField(allow_blank=True)


class JoinRequestSerializer(serializers.Serializer[Any]):
    company_code = serializers.CharField(max_length=12)
    code = serializers.CharField(max_length=12)
    last_name = serializers.CharField(max_length=100)
    first_names = serializers.CharField(max_length=150)
    email = serializers.EmailField()
    phone = serializers.CharField(max_length=32, required=False, allow_blank=True)
    password = serializers.CharField(write_only=True, min_length=10, max_length=128)


class JoinResultSerializer(JoinUnitSerializer):
    state = serializers.ChoiceField(choices=["pending", "confirm_email"])
    username = serializers.CharField()


class JoinConfirmSerializer(serializers.Serializer[Any]):
    token = serializers.CharField(max_length=400)


class JoinConfirmedSerializer(JoinUnitSerializer):
    status = serializers.CharField()
    company_code = serializers.CharField()


class TeamMemberSerializer(serializers.ModelSerializer[User]):
    """An account of the PointQR team (EF-49): super-administrator, support or finance."""

    password = serializers.CharField(write_only=True, required=False, min_length=12)

    class Meta:
        model = User
        fields = [
            "id",
            "username",
            "display_name",
            "email",
            "platform_role",
            "is_active",
            "last_login",
            "password",
        ]
        read_only_fields = ["id", "last_login"]
        extra_kwargs = {"platform_role": {"required": True, "allow_blank": False}}

    def validate_password(self, value: str) -> str:
        from django.contrib.auth.password_validation import validate_password

        validate_password(value)
        return value
