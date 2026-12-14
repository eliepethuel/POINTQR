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
