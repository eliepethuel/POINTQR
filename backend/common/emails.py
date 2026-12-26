"""The one way to write an e-mail: logo, title, text, button, and the same content in plain text.

``body`` is plain text, paragraphs separated by a blank line; everything is escaped in the HTML
version. The logo is served by the site (frontend/public/email), never attached.

``name`` opens the message with « Bonjour <name>, »: an e-mail to several people is therefore one
message each (``send_to_each``), which also keeps their addresses from one another.
"""

import logging
import re
from collections.abc import Iterable, Sequence
from typing import Any

from django.conf import settings
from django.core.mail import EmailMultiAlternatives
from django.template.loader import render_to_string

logger = logging.getLogger(__name__)

#: A greeting already typed at the top of a text (announcements): never two in a row.
_GREETING = re.compile(r"bonjour\b[^\n]{0,60}", re.IGNORECASE)

#: Text and address of the button.
Button = tuple[str, str]


def app_url(path: str) -> str:
    return f"{settings.FRONTEND_URL}{path}"


def build_email(
    subject: str,
    body: str,
    to: Sequence[str],
    *,
    name: str | None = None,
    title: str = "",
    button: Button | None = None,
    details: Sequence[tuple[str, str]] = (),
    note: str = "",
    reply_to: Sequence[str] | None = None,
) -> EmailMultiAlternatives:
    paragraphs = [part.strip() for part in body.split("\n\n") if part.strip()]
    preview = next((p for p in paragraphs if not _GREETING.fullmatch(p)), "")
    if name is not None:  # None: not written to a person (support mailbox, technical test)
        if paragraphs and _GREETING.fullmatch(paragraphs[0]):
            paragraphs.pop(0)
        paragraphs.insert(0, f"Bonjour {name.strip()}".strip() + ",")
    text = list(paragraphs)
    if details:
        text.append("\n".join(f"{label} : {value}" for label, value in details))
    if button:
        text.append(f"{button[0]} :\n{button[1]}")
    if note:
        text.append(note)
    message = EmailMultiAlternatives(
        subject,
        "\n\n".join([*text, "— PointQR"]),
        settings.DEFAULT_FROM_EMAIL,
        list(to),
        reply_to=list(reply_to) if reply_to else None,
    )
    context: dict[str, Any] = {
        "title": title or subject.removeprefix("[PointQR] "),
        "preview": preview,
        "paragraphs": paragraphs,
        "details": details,
        "button": button,
        "note": note,
        "site": settings.FRONTEND_URL,
    }
    message.attach_alternative(render_to_string("email/message.html", context), "text/html")
    return message


def send_to_each(
    people: Iterable[tuple[str, str]],
    subject: str,
    body: str,
    *,
    attachments: Sequence[tuple[str, bytes]] = (),
    **options: Any,
) -> int:
    """One message per (address, name); a refused address does not hold back the others."""
    names: dict[str, str] = {}
    for address, name in people:
        if address:
            names.setdefault(address, name)
    sent = 0
    for address, name in names.items():
        message = build_email(subject, body, [address], name=name, **options)
        for filename, content in attachments:
            message.attach(filename, content)
        try:
            sent += message.send() or 0
        except Exception:
            logger.warning("E-mail « %s » not sent", subject, exc_info=True)
    return sent
