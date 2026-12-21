from typing import Any

from django.conf import settings
from django.db.models import QuerySet
from drf_spectacular.utils import extend_schema
from rest_framework import mixins, serializers, viewsets
from rest_framework.decorators import action
from rest_framework.request import Request
from rest_framework.response import Response

from . import push, services
from .models import Notification, PushSubscription


class NotificationSerializer(serializers.ModelSerializer[Notification]):
    class Meta:
        model = Notification
        fields = ["id", "kind", "title", "body", "link", "read_at", "created_at"]
        read_only_fields = fields


class MarkReadSerializer(serializers.Serializer[Any]):
    ids = serializers.ListField(child=serializers.UUIDField(), required=False)
    #: Only the notifications of one menu entry, e.g. « /app/demandes » (the page was opened).
    section = serializers.CharField(required=False, allow_blank=True, max_length=100)


class UnreadSerializer(serializers.Serializer[Any]):
    unread = serializers.IntegerField()
    #: Unread notifications per menu entry (« /app/demandes »: 2), for the badges of the menu.
    by_section = serializers.DictField(child=serializers.IntegerField())


class PushKeySerializer(serializers.Serializer[Any]):
    #: Empty when push is not configured on this server: the app then hides the switch.
    public_key = serializers.CharField(allow_blank=True)


class PushSubscriptionSerializer(serializers.Serializer[Any]):
    endpoint = serializers.URLField(max_length=1000)
    p256dh = serializers.CharField(max_length=200)
    auth = serializers.CharField(max_length=100)

    def validate_endpoint(self, value: str) -> str:
        if not push.allowed_endpoint(value):
            raise serializers.ValidationError("Service de notification non reconnu.")
        return value


class PushEndpointSerializer(serializers.Serializer[Any]):
    endpoint = serializers.URLField(max_length=1000)


class NotificationViewSet(mixins.ListModelMixin, viewsets.GenericViewSet[Notification]):
    """The current user's notifications."""

    serializer_class = NotificationSerializer
    queryset = Notification.objects.none()

    def get_queryset(self) -> QuerySet[Notification]:
        qs = Notification.objects.filter(user=self.request.user)
        if self.request.query_params.get("unread") in ("1", "true"):
            qs = qs.filter(read_at__isnull=True)
        return qs

    @extend_schema(
        operation_id="notifications_mark_read", request=MarkReadSerializer, responses={200: None}
    )
    @action(detail=False, methods=["post"], url_path="mark-read")
    def mark_read(self, request: Request) -> Response:
        data = MarkReadSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        count = services.mark_read(
            request.user,  # type: ignore[arg-type]
            data.validated_data.get("ids"),
            data.validated_data.get("section", ""),
        )
        return Response({"updated": count})

    @extend_schema(operation_id="notifications_unread", responses=UnreadSerializer)
    @action(detail=False, methods=["get"], pagination_class=None)
    def unread(self, request: Request) -> Response:
        by_section = services.unread_by_section(request.user)  # type: ignore[arg-type]
        count = Notification.objects.filter(user=request.user, read_at__isnull=True).count()
        return Response({"unread": count, "by_section": by_section})

    @extend_schema(operation_id="notifications_push_key", responses=PushKeySerializer)
    @action(detail=False, methods=["get"], url_path="push-key", pagination_class=None)
    def push_key(self, request: Request) -> Response:
        return Response({"public_key": settings.VAPID_PUBLIC_KEY if push.enabled() else ""})

    @extend_schema(
        operation_id="notifications_push_subscribe",
        request=PushSubscriptionSerializer,
        responses={204: None},
    )
    @action(detail=False, methods=["post"], url_path="push-subscribe")
    def push_subscribe(self, request: Request) -> Response:
        data = PushSubscriptionSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        v = data.validated_data
        # A browser keeps its endpoint across sign-ins: it now belongs to whoever is signed in.
        PushSubscription.objects.update_or_create(
            endpoint=v["endpoint"],
            defaults={
                "user": request.user,
                "p256dh": v["p256dh"],
                "auth": v["auth"],
                "user_agent": request.headers.get("User-Agent", "")[:300],
            },
        )
        return Response(status=204)

    @extend_schema(
        operation_id="notifications_push_unsubscribe",
        request=PushEndpointSerializer,
        responses={204: None},
    )
    @action(detail=False, methods=["post"], url_path="push-unsubscribe")
    def push_unsubscribe(self, request: Request) -> Response:
        data = PushEndpointSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        PushSubscription.objects.filter(
            user=request.user, endpoint=data.validated_data["endpoint"]
        ).delete()
        return Response(status=204)
