from typing import Any

from drf_spectacular.utils import extend_schema_field
from rest_framework import serializers

from apps.schedules.models import Schedule

from .models import Agent, Device, DeviceChangeRequest, OrgUnit, Site


class SiteSerializer(serializers.ModelSerializer[Site]):
    agent_count = serializers.IntegerField(read_only=True, required=False)

    class Meta:
        model = Site
        fields = [
            "id",
            "name",
            "address",
            "latitude",
            "longitude",
            "radius_m",
            "allowed_wifi",
            "is_active",
            "agent_count",
            "created_at",
        ]
        read_only_fields = ["id", "created_at", "agent_count"]

    def validate_allowed_wifi(self, value: Any) -> list[str]:
        if not isinstance(value, list) or not all(isinstance(v, str) for v in value):
            raise serializers.ValidationError("Liste de noms de réseaux attendue.")
        return [v.strip() for v in value if v.strip()]


class OrgUnitSerializer(serializers.ModelSerializer[OrgUnit]):
    manager_name = serializers.CharField(source="manager.full_name", read_only=True, default=None)

    class Meta:
        model = OrgUnit
        fields = ["id", "name", "kind", "parent", "manager", "manager_name"]
        read_only_fields = ["id", "manager_name"]

    def validate(self, attrs: dict[str, Any]) -> dict[str, Any]:
        parent = attrs.get("parent")
        node = self.instance
        while parent is not None and node is not None:
            if parent.pk == node.pk:
                raise serializers.ValidationError(
                    {"parent": "Une unité ne peut pas être sa propre parente."}
                )
            parent = parent.parent
        return attrs


class OrgTreeNodeSerializer(serializers.Serializer[Any]):
    id = serializers.UUIDField()
    name = serializers.CharField()
    kind = serializers.CharField()
    manager_name = serializers.CharField(allow_null=True)
    agent_count = serializers.IntegerField()
    children = serializers.ListField(child=serializers.DictField())


class AgentSerializer(serializers.ModelSerializer[Agent]):
    full_name = serializers.CharField(read_only=True)
    site_name = serializers.CharField(source="site.name", read_only=True, default=None)
    org_unit_name = serializers.CharField(source="org_unit.name", read_only=True, default=None)
    has_device = serializers.BooleanField(read_only=True, required=False)
    avatar_url = serializers.SerializerMethodField()
    account = serializers.SerializerMethodField(
        help_text="none : pas encore invité · invited : lien envoyé · active : compte activé"
    )

    class Meta:
        model = Agent
        fields = [
            "id",
            "employee_number",
            "last_name",
            "first_names",
            "full_name",
            "job_title",
            "phone",
            "email",
            "site",
            "site_name",
            "org_unit",
            "org_unit_name",
            "schedule",
            "status",
            "has_device",
            "account",
            "avatar_url",
            "created_at",
        ]
        read_only_fields = [
            "id",
            "full_name",
            "site_name",
            "org_unit_name",
            "has_device",
            "created_at",
        ]
        # Left empty on creation: the next free number is given (001, 002…).
        extra_kwargs = {"employee_number": {"required": False, "allow_blank": True}}

    def validate_employee_number(self, value: str) -> str:
        value = value.strip()
        if not value and self.instance is not None:
            raise serializers.ValidationError("Le matricule est obligatoire.")
        return value

    @extend_schema_field(
        serializers.ChoiceField(
            choices=[("none", "none"), ("invited", "invited"), ("active", "active")]
        )
    )
    @extend_schema_field(serializers.CharField(allow_null=True))
    def get_avatar_url(self, agent: Agent) -> str | None:
        """The photo of the agent's account, if they set one."""
        from apps.accounts.avatars import avatar_url
        from apps.accounts.models import User

        path = getattr(agent, "account_avatar", None)
        if path is None and not hasattr(agent, "account_avatar"):
            user = User.objects.filter(agent=agent).only("avatar").first()
            path = user.avatar if user else ""
        return avatar_url(type("A", (), {"avatar": path or ""})())

    def get_account(self, agent: Agent) -> str:
        """EF-09 account state; annotated by ``selectors.agents_list``, computed otherwise."""
        active = getattr(agent, "has_active_account", None)
        if active is not None:
            if active:
                return "active"
            return "invited" if getattr(agent, "has_pending_invite", False) else "none"
        from apps.accounts.invitations import account_state
        from apps.accounts.models import User

        return account_state(User.objects.filter(agent=agent).first())


class DeviceSerializer(serializers.ModelSerializer[Device]):
    class Meta:
        model = Device
        fields = ["id", "agent", "model", "os", "bound_at", "is_active", "revoked_at"]
        read_only_fields = fields


class DeviceChangeRequestSerializer(serializers.ModelSerializer[DeviceChangeRequest]):
    agent_name = serializers.CharField(source="agent.full_name", read_only=True)

    class Meta:
        model = DeviceChangeRequest
        fields = ["id", "agent", "agent_name", "model", "os", "status", "decided_at", "created_at"]
        read_only_fields = fields


class ImportErrorSerializer(serializers.Serializer[Any]):
    line = serializers.IntegerField()
    field = serializers.CharField()
    message = serializers.CharField()


class InvitationSerializer(serializers.Serializer[Any]):
    username = serializers.CharField()
    link = serializers.CharField(
        help_text="Lien d'activation, à afficher en QR si l'agent n'a pas d'e-mail"
    )
    expires_at = serializers.DateTimeField()
    sent_to = serializers.CharField(allow_blank=True)


class InviteAllSerializer(serializers.Serializer[Any]):
    invited = serializers.IntegerField()
    emailed = serializers.IntegerField()
    without_email = serializers.IntegerField()
    skipped = serializers.IntegerField()


class ImportReportSerializer(serializers.Serializer[Any]):
    total = serializers.IntegerField()
    created = serializers.IntegerField()
    updated = serializers.IntegerField()
    dry_run = serializers.BooleanField()
    # Not named `errors`: that name is the serializer's own validation-errors property.
    line_errors = ImportErrorSerializer(many=True, source="errors")


class ImportRequestSerializer(serializers.Serializer[Any]):
    file = serializers.FileField()
    dry_run = serializers.BooleanField(default=False)


class ApproveJoinSerializer(serializers.Serializer[Any]):
    """What the administrator gives a member who joined with a collective code (EF-53)."""

    #: Empty: the number given when the member joined (001, 002…) is kept.
    employee_number = serializers.CharField(max_length=32, required=False, allow_blank=True)
    site = serializers.PrimaryKeyRelatedField(
        queryset=Site.objects.all(), required=False, allow_null=True
    )
    schedule = serializers.PrimaryKeyRelatedField(
        queryset=Schedule.objects.all(), required=False, allow_null=True
    )
    org_unit = serializers.PrimaryKeyRelatedField(
        queryset=OrgUnit.objects.all(), required=False, allow_null=True
    )
    job_title = serializers.CharField(max_length=120, required=False, allow_blank=True)

    def __init__(self, *args: Any, **kwargs: Any) -> None:
        super().__init__(*args, **kwargs)
        # Tenant managers scope the queryset when it is built: build it inside the request.
        self.fields["site"].queryset = Site.objects.all()  # type: ignore[attr-defined]
        self.fields["schedule"].queryset = Schedule.objects.all()  # type: ignore[attr-defined]
        self.fields["org_unit"].queryset = OrgUnit.objects.all()  # type: ignore[attr-defined]
