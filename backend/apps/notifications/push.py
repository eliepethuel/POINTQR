"""Web Push delivery (VAPID). Best effort: a dead subscription is removed, nothing ever fails."""

import json
import logging
from typing import Any
from urllib.parse import urlsplit

from django.conf import settings

from .models import Notification, PushSubscription

logger = logging.getLogger(__name__)

#: Gone (404/410): the browser revoked the subscription, it will never work again.
GONE = {404, 410}


def enabled() -> bool:
    return bool(settings.VAPID_PUBLIC_KEY and settings.VAPID_PRIVATE_KEY)


def allowed_endpoint(url: str) -> bool:
    """Only the browsers' push services: the server must never call an address of a user's choice
    (its own database, storage…). ``PUSH_SERVICES`` lists hosts; « .x.com » is any host of x.com.
    """
    try:
        parts = urlsplit(url)
        port = parts.port
    except ValueError:
        return False
    host = (parts.hostname or "").lower()
    if parts.scheme != "https" or port not in (None, 443) or parts.username is not None:
        return False
    return any(
        host.endswith(known) if known.startswith(".") else host == known
        for known in settings.PUSH_SERVICES
    )


def payload_for(notification: Notification) -> dict[str, Any]:
    """The Angular service worker shows ``notification`` and opens ``url`` on a tap."""
    url = notification.link or "/"
    return {
        "notification": {
            "title": notification.title,
            "body": notification.body,
            "icon": "/icons/icon-192.png",
            "tag": str(notification.id),
            "data": {
                "onActionClick": {"default": {"operation": "navigateLastFocusedOrOpen", "url": url}}
            },
        }
    }


def send(notification: Notification) -> int:
    """Push one notification to every device of its recipient; returns how many accepted it."""
    if not enabled():
        return 0
    from pywebpush import WebPushException, webpush

    data = json.dumps(payload_for(notification))
    delivered = 0
    for sub in PushSubscription.objects.filter(user_id=notification.user_id):
        if not allowed_endpoint(sub.endpoint):  # recorded before the check at subscription
            logger.warning("Push address not allowed, removed: %s", sub.endpoint[:60])
            sub.delete()
            continue
        try:
            webpush(
                subscription_info={
                    "endpoint": sub.endpoint,
                    "keys": {"p256dh": sub.p256dh, "auth": sub.auth},
                },
                data=data,
                vapid_private_key=settings.VAPID_PRIVATE_KEY,
                vapid_claims={"sub": settings.VAPID_SUBJECT},
                ttl=12 * 3600,
                timeout=10,
            )
            delivered += 1
        except WebPushException as exc:
            status = getattr(exc.response, "status_code", None)
            if status in GONE:
                sub.delete()
            else:
                logger.warning("Push refused (%s) for %s", status, sub.endpoint[:60])
        except Exception:
            logger.warning("Push failed for %s", sub.endpoint[:60], exc_info=True)
    return delivered
