"""« Aide » form and public contact form: both become an e-mail to the PointQR team."""

from unittest import mock

import pytest
from django.core import mail
from django.core.cache import cache
from django.test import override_settings
from rest_framework.test import APIClient
from rest_framework.throttling import ScopedRateThrottle

from apps.accounts.models import Role

pytestmark = pytest.mark.django_db

TEAM = override_settings(SUPPORT_EMAIL="equipe@pointqr.test")
HELP = {
    "category": "problem",
    "subject": "Le QR ne scanne pas",
    "message": "Depuis ce matin la tablette de l'accueil affiche une erreur.",
    "phone": "07 00 00 00 00",
    "page": "/app/bornes",
}
CONTACT = {
    "topic": "demo",
    "name": "Awa Traoré",
    "company": "Boulangerie Kadjo",
    "email": "awa@kadjo.ci",
    "message": "Nous avons 40 employés sur deux sites, pouvez-vous nous faire une démonstration ?",
}


@pytest.fixture(autouse=True)
def _fresh_throttles():
    cache.clear()


@TEAM
def test_an_administrator_s_message_reaches_the_team_with_the_context(
    company_x, make_client, django_capture_on_commit_callbacks
):
    owner = make_client(company_x, Role.OWNER)
    with django_capture_on_commit_callbacks(execute=True):
        res = owner.post("/api/v1/support/messages/", HELP, format="json")
    assert res.status_code == 202, res.content
    assert len(mail.outbox) == 1
    sent = mail.outbox[0]
    assert sent.to == ["equipe@pointqr.test"]
    assert "Problème technique" in sent.subject and company_x.legal_name in sent.subject
    assert company_x.code in sent.body and "Le QR ne scanne pas" in sent.body
    assert "07 00 00 00 00" in sent.body and "/app/bornes" in sent.body


@TEAM
def test_agents_write_to_their_company_not_to_pointqr(company_x, make_client):
    agent = make_client(company_x, Role.AGENT)
    assert agent.post("/api/v1/support/messages/", HELP, format="json").status_code == 403


@TEAM
def test_an_empty_message_is_refused(company_x, make_client):
    owner = make_client(company_x, Role.OWNER)
    res = owner.post("/api/v1/support/messages/", HELP | {"message": ""}, format="json")
    assert res.status_code == 400
    assert not mail.outbox


@override_settings(SUPPORT_EMAIL="")
def test_without_a_team_mailbox_the_sender_is_told_so(company_x, make_client):
    owner = make_client(company_x, Role.OWNER)
    res = owner.post("/api/v1/support/messages/", HELP, format="json")
    assert res.status_code == 503 and res.json()["code"] == "support_unavailable"


@TEAM
def test_a_visitor_asks_for_a_demo(django_capture_on_commit_callbacks):
    with django_capture_on_commit_callbacks(execute=True):
        res = APIClient().post("/api/v1/contact/", CONTACT, format="json")
    assert res.status_code == 202, res.content
    sent = mail.outbox[0]
    assert "Demande de démonstration" in sent.subject and "Boulangerie Kadjo" in sent.subject
    assert sent.reply_to == ["awa@kadjo.ci"]
    assert "40 employés" in sent.body


@TEAM
def test_a_visitor_must_leave_a_way_to_be_answered():
    res = APIClient().post("/api/v1/contact/", CONTACT | {"email": "", "phone": ""}, format="json")
    assert res.status_code == 400


@TEAM
def test_bots_filling_the_hidden_field_are_silently_dropped(django_capture_on_commit_callbacks):
    with django_capture_on_commit_callbacks(execute=True):
        res = APIClient().post(
            "/api/v1/contact/", CONTACT | {"website": "http://spam.example"}, format="json"
        )
    assert res.status_code == 202
    assert not mail.outbox


@TEAM
def test_the_public_form_is_rate_limited():
    client = APIClient()
    rates = ScopedRateThrottle.THROTTLE_RATES | {"contact": "2/hour"}
    with mock.patch.object(ScopedRateThrottle, "THROTTLE_RATES", rates):
        codes = [
            client.post("/api/v1/contact/", CONTACT, format="json").status_code for _ in range(3)
        ]
    assert codes == [202, 202, 429]
