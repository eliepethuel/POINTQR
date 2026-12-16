"""The delivery check command used after configuring Brevo."""

from io import StringIO

import pytest
from django.core import mail
from django.core.management import CommandError, call_command
from django.test import override_settings


def test_the_test_e_mail_goes_to_the_given_address():
    out = StringIO()
    call_command("send_test_email", "moi@exemple.ci", stdout=out)
    assert [m.to for m in mail.outbox] == [["moi@exemple.ci"]]
    assert "Envoyé" in out.getvalue()


@override_settings(SUPPORT_EMAIL="equipe@pointqr.test")
def test_without_an_address_it_goes_to_the_support_mailbox():
    call_command("send_test_email", stdout=StringIO())
    assert mail.outbox[0].to == ["equipe@pointqr.test"]


def test_without_any_address_it_says_so():
    with pytest.raises(CommandError):
        call_command("send_test_email", stdout=StringIO())


@override_settings(
    EMAIL_PRIMARY_BACKEND="common.tests.test_mail.RefusingBackend",
    EMAIL_FALLBACKS=[{"EMAIL_BACKEND": "django.core.mail.backends.locmem.EmailBackend"}],
)
def test_each_provider_is_tried_on_its_own():
    out, err = StringIO(), StringIO()
    call_command("send_test_email", "moi@exemple.ci", stdout=out, stderr=err)
    assert "[principal] Échec" in err.getvalue()
    assert "[secours] Envoyé" in out.getvalue()
    assert len(mail.outbox) == 1


@override_settings(EMAIL_PRIMARY_BACKEND="common.tests.test_mail.RefusingBackend")
def test_it_fails_when_no_provider_sends():
    with pytest.raises(CommandError, match="Aucun service"):
        call_command("send_test_email", "moi@exemple.ci", stdout=StringIO(), stderr=StringIO())
