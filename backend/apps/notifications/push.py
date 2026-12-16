"""Web Push delivery (VAPID). Best effort: a dead subscription is removed, nothing ever fails."""

import json
import logging
from typing import Any

from django.conf import settings

from .models import Notification, PushSubscription

logger = logging.getLogger(__name__)

#: Gone (404/410): the browser revoked the subscription, it will never work again.
GONE = {404, 410}


def enabled() -> bool:
    return bool(settings.VAPID_PUBLIC_KEY and settings.VAPID_PRIVATE_KEY)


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
