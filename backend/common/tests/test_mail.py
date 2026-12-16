import logging
import smtplib

import pytest
from django.core.mail import EmailMultiAlternatives
from django.core.mail.backends.base import BaseEmailBackend
from django.test import override_settings

from common.mail import FailoverBackend, LinkLoggingBackend, links_of, providers


def _message() -> EmailMultiAlternatives:
    message = EmailMultiAlternatives(
        "Confirmez votre inscription",
        "Ouvrez http://localhost:4200/inscription/confirmer?jeton=abc.\nÀ bientôt.",
        to=["rh@example.ci"],
    )
    message.attach_alternative(
        '<a href="http://localhost:4200/inscription/confirmer?jeton=abc">Confirmer</a>', "text/html"
    )
    return message


def test_links_are_found_once_in_text_and_html():
    assert links_of(_message()) == ["http://localhost:4200/inscription/confirmer?jeton=abc"]


@override_settings(EMAIL_INNER_BACKEND="django.core.mail.backends.locmem.EmailBackend")
def test_links_are_logged_before_delivery(caplog):
    from django.core import mail

    with caplog.at_level(logging.WARNING, logger="pointqr.mail"):
        sent = LinkLoggingBackend().send_messages([_message()])
    assert sent == 1
    assert len(mail.outbox) == 1
    assert "jeton=abc" in caplog.text
    assert "rh@example.ci" in caplog.text


class RefusingBackend(BaseEmailBackend):
    """A provider that refuses everything, like Brevo before the account is activated."""

    def send_messages(self, email_messages):
        raise smtplib.SMTPDataError(502, b"5.7.0 Your SMTP account is not yet activated.")


REFUSING = "common.tests.test_mail.RefusingBackend"
LOCMEM = "django.core.mail.backends.locmem.EmailBackend"
FALLBACK = {"EMAIL_BACKEND": LOCMEM, "EMAIL_HOST": "smtp-relay.brevo.com"}


@override_settings(EMAIL_PRIMARY_BACKEND=LOCMEM, EMAIL_FALLBACKS=[FALLBACK])
def test_the_main_provider_sends_when_it_works(caplog):
    from django.core import mail

    with caplog.at_level(logging.WARNING, logger="pointqr.mail"):
        sent = FailoverBackend().send_messages([_message(), _message()])
    assert sent == 2
    assert len(mail.outbox) == 2
    assert caplog.text == ""


@override_settings(EMAIL_PRIMARY_BACKEND=REFUSING, EMAIL_FALLBACKS=[FALLBACK])
def test_a_refused_e_mail_goes_through_the_fallback(caplog):
    from django.core import mail

    with caplog.at_level(logging.WARNING, logger="pointqr.mail"):
        sent = FailoverBackend().send_messages([_message()])
    assert sent == 1
    assert [m.to for m in mail.outbox] == [["rh@example.ci"]]
    assert "not yet activated" in caplog.text
    assert "secours smtp-relay.brevo.com" in caplog.text


@override_settings(EMAIL_PRIMARY_BACKEND=REFUSING, EMAIL_FALLBACKS=[{"EMAIL_BACKEND": REFUSING}])
def test_when_every_provider_refuses_the_error_is_raised_for_the_task_retry():
    with pytest.raises(smtplib.SMTPDataError):
        FailoverBackend().send_messages([_message()])
    assert FailoverBackend(fail_silently=True).send_messages([_message()]) == 0


@override_settings(
    EMAIL_HOST="smtp.resend.com",
    EMAIL_PRIMARY_BACKEND=LOCMEM,
    EMAIL_FALLBACKS=[
        {
            "EMAIL_BACKEND": "django.core.mail.backends.smtp.EmailBackend",
            "EMAIL_HOST": "smtp-relay.brevo.com",
            "EMAIL_PORT": 587,
            "EMAIL_HOST_USER": "login@smtp-brevo.com",
            "EMAIL_HOST_PASSWORD": "key",
            "EMAIL_USE_TLS": True,
            "EMAIL_FILE_PATH": "",
        }
    ],
)
def test_the_fallback_url_becomes_its_own_smtp_connection():
    (main_host, _), (host, smtp) = providers()
    assert (main_host, host) == ("smtp.resend.com", "smtp-relay.brevo.com")
    assert (smtp.host, smtp.port, smtp.username, smtp.password) == (
        "smtp-relay.brevo.com",
        587,
        "login@smtp-brevo.com",
        "key",
    )
    assert smtp.use_tls is True
