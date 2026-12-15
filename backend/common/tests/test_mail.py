import logging

from django.core.mail import EmailMultiAlternatives
from django.test import override_settings

from common.mail import LinkLoggingBackend, links_of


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
