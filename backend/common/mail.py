"""E-mail backends: a second provider when the first one fails, and link logging in development.

``FailoverBackend`` (EMAIL_FALLBACK_URL set): every e-mail goes through EMAIL_URL; if that
provider refuses it or cannot be reached (account not activated, quota, outage), the same e-mail
is sent through the fallback one. Both must have the sender's domain authenticated.

``LinkLoggingBackend``: with real delivery configured on a workstation (EMAIL_URL), an e-mail that never arrives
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

_OPTIONS = {
    "EMAIL_HOST": "host",
    "EMAIL_PORT": "port",
    "EMAIL_HOST_USER": "username",
    "EMAIL_HOST_PASSWORD": "password",
    "EMAIL_USE_TLS": "use_tls",
    "EMAIL_USE_SSL": "use_ssl",
}

_LINK = re.compile(r"https?://[^\s\"'<>]+")


def links_of(message: EmailMessage) -> list[str]:
    bodies = [str(message.body or "")]
    if not _LINK.search(bodies[0]):  # otherwise the HTML version only repeats them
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


def providers(**kwargs: Any) -> list[tuple[str, BaseEmailBackend]]:
    """(host, connection) of EMAIL_URL then of each fallback, in the order they are tried."""
    primary = getattr(settings, "EMAIL_PRIMARY_BACKEND", settings.EMAIL_BACKEND)
    found = [(str(getattr(settings, "EMAIL_HOST", "")), get_connection(primary, **kwargs))]
    for config in getattr(settings, "EMAIL_FALLBACKS", []):
        options = {_OPTIONS[key]: value for key, value in config.items() if key in _OPTIONS}
        found.append(
            (str(config.get("EMAIL_HOST", "")), get_connection(config["EMAIL_BACKEND"], **options))
        )
    return found


class FailoverBackend(BaseEmailBackend):
    def __init__(self, fail_silently: bool = False, **kwargs: Any) -> None:
        super().__init__(fail_silently=fail_silently)
        self.providers = providers(fail_silently=False, **kwargs)

    def send_messages(self, email_messages: Sequence[EmailMessage]) -> int:
        sent = 0
        for message in email_messages:  # one by one: a refusal reroutes only that e-mail
            error: Exception | None = None
            for host, connection in self.providers:
                try:
                    sent += connection.send_messages([message]) or 0
                except Exception as exc:  # SMTP refusal, timeout, DNS… : next provider
                    logger.warning("E-mail « %s » refusé par %s : %s", message.subject, host, exc)
                    error = exc
                    continue
                if error is not None:
                    logger.warning("E-mail « %s » envoyé par le secours %s", message.subject, host)
                break
            else:
                if error is not None and not self.fail_silently:
                    raise error
        return sent
