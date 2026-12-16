"""WebSocket ``/ws/live/`` (alias ``/ws/dashboard/``): live events for every signed-in person.

Everyone follows their own group (notifications, their check-ins, their requests); administrators
also follow the whole company (checkin.accepted, checkin.refused, kiosk.status, request.created).

The access JWT travels in the subprotocol list (``["pointqr.v1", "bearer.<jwt>"]``), not in the
URL: query strings end up in proxy and server access logs.
"""

from typing import Any

from channels.db import database_sync_to_async
from channels.generic.websocket import AsyncJsonWebsocketConsumer
from rest_framework_simplejwt.exceptions import TokenError
from rest_framework_simplejwt.tokens import AccessToken

from .events import company_group, user_group


@database_sync_to_async
def _scope_for(user_id: str, company_id: str) -> list[str] | None:
    """Administrators follow the whole company live (ADR-0016); everyone follows themself."""
    from apps.accounts.models import ADMIN_ROLES, User
    from apps.tenancy.context import tenant_context
    from apps.tenancy.models import Company

    with tenant_context(company_id):
        company = Company.objects.filter(id=company_id, status=Company.Status.ACTIVE).first()
        user = User.objects.filter(id=user_id, is_active=True, company_id=company_id).first()
        if company is None or user is None:
            return None
        groups = [user_group(user.id)]
        if set(user.roles) & ADMIN_ROLES:
            groups.append(company_group(company_id))
        return groups


PROTOCOL = "pointqr.v1"
BEARER = "bearer."


def _bearer(subprotocols: list[str]) -> str:
    return next((p[len(BEARER) :] for p in subprotocols if p.startswith(BEARER)), "")


class DashboardConsumer(AsyncJsonWebsocketConsumer):
    groups_joined: list[str]

    async def connect(self) -> None:
        self.groups_joined = []
        raw = _bearer(list(self.scope.get("subprotocols") or []))
        try:
            token = AccessToken(raw)  # type: ignore[arg-type]  # a raw JWT string
        except TokenError:
            await self.close(code=4401)
            return
        company_id = token.get("company_id")
        if not company_id:
            await self.close(code=4403)
            return
        groups = await _scope_for(str(token["user_id"]), str(company_id))
        if groups is None:
            await self.close(code=4403)
            return
        for group in groups:
            await self.channel_layer.group_add(group, self.channel_name)
        self.groups_joined = groups
        await self.accept(subprotocol=PROTOCOL)
        await self.send_json({"event": "hello", "payload": {"groups": len(groups)}})

    async def disconnect(self, code: int) -> None:
        for group in getattr(self, "groups_joined", []):
            await self.channel_layer.group_discard(group, self.channel_name)

    async def dashboard_event(self, message: dict[str, Any]) -> None:
        await self.send_json({"event": message["event"], "payload": message["payload"]})
