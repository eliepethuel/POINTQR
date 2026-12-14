"""Outgoing e-mails of the system app (Celery)."""

from celery import shared_task
from django.conf import settings
from django.core.mail import EmailMessage


@shared_task(name="system.send_support_message", autoretry_for=(OSError,), max_retries=3)
def send_support_message(subject: str, body: str, reply_to: list[str]) -> None:
    """A message for the PointQR team; « Répondre à » is the sender, when known."""
    EmailMessage(
        subject,
        body,
        settings.DEFAULT_FROM_EMAIL,
        [settings.SUPPORT_EMAIL],
        reply_to=reply_to or None,
    ).send()
