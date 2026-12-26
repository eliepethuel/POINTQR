"""The one way to write an e-mail: logo, title, text, button, and the same content in plain text.

``body`` is plain text, paragraphs separated by a blank line; everything is escaped in the HTML
version. The logo is served by the site (frontend/public/email), never attached.
"""

from collections.abc import Sequence
from typing import Any

from django.conf import settings
from django.core.mail import EmailMultiAlternatives
from django.template.loader import render_to_string

#: Text and address of the button.
Button = tuple[str, str]


def app_url(path: str) -> str:
    return f"{settings.FRONTEND_URL}{path}"


def build_email(
    subject: str,
    body: str,
    to: Sequence[str],
    *,
    title: str = "",
    button: Button | None = None,
    details: Sequence[tuple[str, str]] = (),
    note: str = "",
    reply_to: Sequence[str] | None = None,
) -> EmailMultiAlternatives:
    paragraphs = [part.strip() for part in body.split("\n\n") if part.strip()]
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
        "preview": next((p for p in paragraphs if not p.startswith("Bonjour")), ""),
        "paragraphs": paragraphs,
        "details": details,
        "button": button,
        "note": note,
        "site": settings.FRONTEND_URL,
    }
    message.attach_alternative(render_to_string("email/message.html", context), "text/html")
    return message
