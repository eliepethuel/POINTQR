"""An administrator checks in too (« Mon pointage »): their account gets its own agent record.

The record works like any employee's: personal QR (badge) shown at a kiosk, phone check-in by
scanning the kiosk QR, history, lateness, reports. It counts as an agent of the offer.
"""

from typing import Any

from django.db import transaction
from drf_spectacular.utils import extend_schema
from rest_framework import serializers
from rest_framework.request import Request
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.audit.services import record
from apps.tenancy import lifecycle
from common.exceptions import DomainError
from common.request import company_of

from .models import Role, User
from .permissions import IsAdmin, support_access_id


def split_name(display_name: str, fallback: str) -> tuple[str, str]:
    words = (display_name or fallback).split()
    if len(words) < 2:
        return (words[0] if words else fallback), "-"
    return " ".join(words[:-1]), words[-1]


def enable_self_checkin(user: User, company: Any, *, request: Any = None) -> User:
    from apps.organization import services
    from apps.organization.models import Agent

    if user.agent_id is not None:
        if Role.AGENT not in user.roles:
            User.objects.filter(pk=user.pk).update(roles=[*user.roles, Role.AGENT])
            user.roles = [*user.roles, Role.AGENT]
        return user
    lifecycle.check_limit(company, "agents")
    first_names, last_name = split_name(user.display_name, user.username)
    with transaction.atomic():
        agent = Agent(
            first_names=first_names,
            last_name=last_name,
            email=user.email,
            job_title="Administrateur" if Role.OWNER not in user.roles else "Responsable",
            employee_number=services.next_employee_number(),
        )
        services.ensure_badge_key(agent)
        agent.save()
        roles = [*user.roles, Role.AGENT] if Role.AGENT not in user.roles else user.roles
        User.objects.filter(pk=user.pk).update(agent=agent, roles=roles)
        user.agent, user.roles = agent, roles
        record(
            "agent.self_enabled",
            agent,
            actor=user,
            request=request,
            after={"employee_number": agent.employee_number},
        )
    lifecycle.forget(company)
    return user


class SelfCheckinSerializer(serializers.Serializer[Any]):
    agent_id = serializers.UUIDField()
    employee_number = serializers.CharField()


class SelfCheckinView(APIView):
    permission_classes = [IsAdmin]

    @extend_schema(
        operation_id="auth_self_checkin_enable", request=None, responses=SelfCheckinSerializer
    )
    def post(self, request: Request) -> Response:
        if support_access_id(request):
            raise DomainError(
                "Accès support en lecture seule.", code="support_read_only", status_code=403
            )
        user = enable_self_checkin(
            request.user,  # type: ignore[arg-type]
            company_of(request),
            request=request._request,
        )
        agent = user.agent
        if agent is None:  # pragma: no cover - enable_self_checkin always links one
            raise DomainError("Fiche agent introuvable.", code="not_found", status_code=404)
        return Response({"agent_id": agent.id, "employee_number": agent.employee_number})
