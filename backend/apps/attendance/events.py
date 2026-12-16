"""Real-time events (WebSocket groups), sent after the transaction commits.

Groups: ``company.<id>`` (administrators), ``unit.<id>`` (a unit's manager) and ``user.<id>``
(one person, on every device: their notifications, their own check-ins, their requests)."""

import logging
from typing import Any
from uuid import UUID

from asgiref.sync import async_to_sync
from channels.layers import get_channel_layer
from django.db import transaction

logger = logging.getLogger(__name__)


def company_group(company_id: UUID | str) -> str:
    return f"company.{company_id}"


def unit_group(unit_id: UUID | str) -> str:
    return f"unit.{unit_id}"


def user_group(user_id: UUID | str) -> str:
    return f"user.{user_id}"


def _send_after_commit(groups: list[str], event: str, payload: dict[str, Any]) -> None:
    def send() -> None:
        layer = get_channel_layer()
        if layer is None:
            return
        message = {"type": "dashboard.event", "event": event, "payload": payload}
        for group in groups:
            try:
                async_to_sync(layer.group_send)(group, message)
            except Exception:  # real time is best effort: never fail the request because of it
                logger.warning("Real-time event %s could not be delivered", event, exc_info=True)

    transaction.on_commit(send)


def publish_to_users(user_ids: list[Any], event: str, payload: dict[str, Any]) -> None:
    """``event`` ∈ notification.created | checkin.mine | request.updated."""
    groups = [user_group(u) for u in user_ids if u]
    if groups:
        _send_after_commit(groups, event, payload)


def publish(
    company_id: UUID | str, event: str, payload: dict[str, Any], unit_id: UUID | str | None = None
) -> None:
    """``event`` ∈ checkin.accepted | checkin.refused | kiosk.status | request.created."""
    groups = [company_group(company_id)] + ([unit_group(unit_id)] if unit_id else [])
    _send_after_commit(groups, event, payload)
