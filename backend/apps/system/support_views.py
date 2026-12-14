"""« Aide » (signed-in administrators) and public contact form: both e-mail the PointQR team."""

from typing import Any

from drf_spectacular.utils import extend_schema
from rest_framework import serializers
from rest_framework.permissions import AllowAny
from rest_framework.request import Request
from rest_framework.response import Response
from rest_framework.throttling import ScopedRateThrottle
from rest_framework.views import APIView

from apps.accounts.permissions import IsAdmin

from . import support


class SupportMessageSerializer(serializers.Serializer[Any]):
    category = serializers.ChoiceField(choices=list(support.SUPPORT_CATEGORIES.items()))
    subject = serializers.CharField(max_length=150)
    message = serializers.CharField(max_length=5000)
    phone = serializers.CharField(max_length=30, required=False, allow_blank=True)
    page = serializers.CharField(max_length=200, required=False, allow_blank=True)


class ContactMessageSerializer(serializers.Serializer[Any]):
    topic = serializers.ChoiceField(choices=list(support.CONTACT_TOPICS.items()))
    name = serializers.CharField(max_length=120)
    company = serializers.CharField(max_length=150, required=False, allow_blank=True)
    email = serializers.EmailField(required=False, allow_blank=True)
    phone = serializers.CharField(max_length=30, required=False, allow_blank=True)
    message = serializers.CharField(max_length=5000)
    #: Honeypot: hidden from people, filled by bots.
    website = serializers.CharField(required=False, allow_blank=True, write_only=True)

    def validate(self, attrs: dict[str, Any]) -> dict[str, Any]:
        if not (attrs.get("email") or attrs.get("phone")):
            raise serializers.ValidationError(
                "Indiquez un e-mail ou un téléphone pour que nous puissions vous répondre."
            )
        return attrs


class SupportMessageView(APIView):
    """An administrator writes to the PointQR team from the app."""

    permission_classes = [IsAdmin]
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "support"

    @extend_schema(
        operation_id="support_message",
        request=SupportMessageSerializer,
        responses={202: None},
        tags=["system"],
    )
    def post(self, request: Request) -> Response:
        data = SupportMessageSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        support.from_customer(request.user, data.validated_data)
        return Response(status=202)


class ContactMessageView(APIView):
    """A visitor of the public site asks for a demo, a quote or information."""

    permission_classes = [AllowAny]
    authentication_classes: list[Any] = []
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "contact"

    @extend_schema(
        operation_id="contact_message",
        request=ContactMessageSerializer,
        responses={202: None},
        tags=["system"],
    )
    def post(self, request: Request) -> Response:
        data = ContactMessageSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        if not data.validated_data.get("website"):  # a filled honeypot gets the same answer
            support.from_visitor(data.validated_data)
        return Response(status=202)
