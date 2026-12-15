"""Development e-mail backend: logs the links of every e-mail, then hands it to the real one.

With real delivery configured on a workstation (EMAIL_URL), an e-mail that never arrives
(SMTP account not activated, spam filter…) used to block the flows that need its link:
signup confirmation, invitation, password reset. The links are now in the worker console
before the delivery is even tried. Development settings only: never in production.
"""

import logging
import re
from collections.abc import Sequence
from typing import Any

from django.conf import settings
from django.core.mail import EmailMessage, get_connection
from django.core.mail.backends.base import BaseEmailBackend

logger = logging.getLogger("pointqr.mail")

_LINK = re.compile(r"https?://[^\s\"'<>]+")


def links_of(message: EmailMessage) -> list[str]:
    bodies = [str(message.body or "")]
    bodies += [str(content) for content, _ in getattr(message, "alternatives", [])]
    seen: dict[str, None] = {}
    for body in bodies:
        for link in _LINK.findall(body):
            seen.setdefault(link.rstrip(".,;)"), None)
    return list(seen)


class LinkLoggingBackend(BaseEmailBackend):
    def __init__(self, fail_silently: bool = False, **kwargs: Any) -> None:
        super().__init__(fail_silently=fail_silently)
        self.inner = get_connection(
            getattr(settings, "EMAIL_INNER_BACKEND", "django.core.mail.backends.smtp.EmailBackend"),
            fail_silently=fail_silently,
            **kwargs,
        )

    def send_messages(self, email_messages: Sequence[EmailMessage]) -> int:
        for message in email_messages:
            links = links_of(message)
            logger.warning(
                "E-mail « %s » à %s%s",
                message.subject,
                ", ".join(message.to),
                "".join(f"\n    lien : {link}" for link in links),
            )
        return self.inner.send_messages(email_messages) or 0
