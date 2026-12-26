"""Self sign-up of a company (EF-50, EF-51, ENF-11, ENF-24, ADR-0018)."""

import re
from datetime import timedelta

import pytest
from django.core import mail
from django.core.cache import cache
from django.utils import timezone
from rest_framework.test import APIClient

from apps.accounts.models import Role, User
from apps.tenancy import lifecycle
from apps.tenancy.context import tenant_context
from apps.tenancy.models import Company, Signup

pytestmark = pytest.mark.django_db

FORM = {
    "legal_name": "Clinique Les Palmiers",
    "sector": "Santé",
    "country": "CI",
    "phone": "+225 07 00 00 00 00",
    "expected_agents": 40,
    "full_name": "Awa Koné",
    "email": "Awa.Kone@palmiers.ci",
    "password": "Palmiers-2026-solide",
    "accept_terms": True,
    "accept_dpa": True,
}


@pytest.fixture
def client():
    return APIClient()


@pytest.fixture(autouse=True)
def _fresh_throttle():
    cache.clear()  # the sign-up throttle is per IP and shared by the tests


def _sign_up(client, capture, **changes):
    with capture(execute=True):
        return client.post("/api/v1/signup/", {**FORM, **changes}, format="json")


def _link_token() -> str:
    found = re.search(r"/inscription/confirmer/(\w+)", mail.outbox[-1].body)
    assert found, mail.outbox[-1].body
    return found.group(1)


def test_sign_up_creates_a_pending_company_and_emails_a_link(
    client, django_capture_on_commit_callbacks
):
    res = _sign_up(client, django_capture_on_commit_callbacks)
    assert res.status_code == 202, res.content
    company = Company.objects.get(legal_name="Clinique Les Palmiers")
    assert company.status == Company.Status.PENDING
    assert company.code == "CLINIQUE" and company.slug == "clinique-les-palmiers"
    assert company.timezone == "Africa/Abidjan" and company.expected_agents == 40
    assert company.offer_range == "general"
    signup = Signup.objects.get(company=company)
    assert signup.email == "awa.kone@palmiers.ci"
    assert signup.terms_version and signup.dpa_version and signup.accepted_at  # ENF-24
    assert len(mail.outbox) == 1 and "/inscription/confirmer/" in mail.outbox[0].body
    assert mail.outbox[0].body.startswith(f"Bonjour {FORM['full_name']},")
    with tenant_context(company.id):
        owner = User.objects.get(company=company)
    assert owner.roles == [Role.OWNER] and owner.username == "awa.kone@palmiers.ci"


def test_the_terms_and_the_data_agreement_must_be_accepted(client):
    res = client.post("/api/v1/signup/", {**FORM, "accept_dpa": False}, format="json")
    assert res.status_code == 400
    assert not Company.objects.filter(legal_name=FORM["legal_name"]).exists()


def test_no_sign_in_before_the_e_mail_is_confirmed(client, django_capture_on_commit_callbacks):
    _sign_up(client, django_capture_on_commit_callbacks)
    res = client.post(
        "/api/v1/auth/login/",
        {"company_code": "CLINIQUE", "username": FORM["email"], "password": FORM["password"]},
        format="json",
    )
    assert res.status_code == 403 and res.json()["code"] == "company_pending"


def test_confirmation_activates_the_company_with_a_14_day_trial(
    client, django_capture_on_commit_callbacks
):
    _sign_up(client, django_capture_on_commit_callbacks)
    token = _link_token()
    with django_capture_on_commit_callbacks(execute=True):
        res = client.post("/api/v1/signup/confirm/", {"token": token}, format="json")
    assert res.status_code == 200, res.content
    assert res.json() == {
        "company_code": "CLINIQUE",
        "company_name": "Clinique Les Palmiers",
        "username": "awa.kone@palmiers.ci",
    }
    company = Company.objects.get(code="CLINIQUE")
    assert company.status == Company.Status.ACTIVE and company.setup_completed_at is None
    state = lifecycle.state(company)
    # 40 agents announced: the trial is on « Équipe » (50 agents), the offer it will buy.
    assert state.status == lifecycle.Status.TRIAL and state.offer.code == "equipe"
    assert state.trial_ends_on == timezone.localdate() + timedelta(days=14)
    later = lifecycle.state(company, timezone.localdate() + timedelta(days=15))
    assert later.offer.code == "gratuit"  # RG-29
    assert "CLINIQUE" in mail.outbox[-1].body  # welcome e-mail with the code

    # Clicked again, even much later: the same page, without a second trial or e-mail.
    Signup.objects.update(expires_at=timezone.now() - timedelta(days=1))
    sent = len(mail.outbox)
    with django_capture_on_commit_callbacks(execute=True):
        again = client.post("/api/v1/signup/confirm/", {"token": token}, format="json")
    assert again.status_code == 200 and again.json() == res.json()
    assert len(mail.outbox) == sent and company.subscriptions.count() == 1

    login = client.post(
        "/api/v1/auth/login/",
        {"company_code": "CLINIQUE", "username": FORM["email"], "password": FORM["password"]},
        format="json",
    )
    assert login.status_code == 200 and login.json()["step"] == "mfa_setup"


def test_an_expired_link_is_refused(client, django_capture_on_commit_callbacks):
    _sign_up(client, django_capture_on_commit_callbacks)
    Signup.objects.update(expires_at=timezone.now() - timedelta(minutes=1))
    res = client.post("/api/v1/signup/confirm/", {"token": _link_token()}, format="json")
    assert res.status_code == 422


def test_a_known_address_gets_the_same_answer_and_no_second_company(
    client, django_capture_on_commit_callbacks
):
    _sign_up(client, django_capture_on_commit_callbacks)
    first_token = _link_token()
    res = _sign_up(client, django_capture_on_commit_callbacks, legal_name="Autre nom")
    assert res.status_code == 202
    assert (
        Company.objects.count()
        == 1 + Company.objects.exclude(legal_name__in=["Clinique Les Palmiers"]).count()
    )
    assert not Company.objects.filter(legal_name="Autre nom").exists()
    assert _link_token() != first_token  # a fresh link replaces the lost one

    client.post("/api/v1/signup/confirm/", {"token": _link_token()}, format="json")
    _sign_up(client, django_capture_on_commit_callbacks)
    assert "existe déjà" in mail.outbox[-1].subject


def test_the_honeypot_silently_drops_robots(client, django_capture_on_commit_callbacks):
    res = _sign_up(client, django_capture_on_commit_callbacks, website="http://spam.example")
    assert res.status_code == 202
    assert not Company.objects.filter(legal_name=FORM["legal_name"]).exists()
    assert mail.outbox == []


def test_sign_ups_are_rate_limited(client, django_capture_on_commit_callbacks):
    codes = [
        _sign_up(client, django_capture_on_commit_callbacks, email=f"p{i}@ex.ci").status_code
        for i in range(6)
    ]
    assert codes[:5] == [202] * 5 and codes[5] == 429


def test_a_second_company_with_the_same_name_gets_its_own_code(
    client, django_capture_on_commit_callbacks
):
    _sign_up(client, django_capture_on_commit_callbacks)
    _sign_up(client, django_capture_on_commit_callbacks, email="autre@palmiers.ci")
    codes = set(
        Company.objects.filter(legal_name="Clinique Les Palmiers").values_list("code", flat=True)
    )
    slugs = set(
        Company.objects.filter(legal_name="Clinique Les Palmiers").values_list("slug", flat=True)
    )
    assert len(codes) == 2 and len(slugs) == 2


def test_the_platform_sees_and_can_suspend_a_new_sign_up(
    client, make_client, django_capture_on_commit_callbacks
):
    _sign_up(client, django_capture_on_commit_callbacks)
    platform = make_client(None)
    stats = platform.get("/api/v1/platform/stats/").json()
    assert stats["pending_companies"] >= 1 and stats["signups_last_7_days"] >= 1
    company = Company.objects.get(code="CLINIQUE")
    res = platform.post(f"/api/v1/platform/companies/{company.id}/suspend/")
    assert res.status_code == 200
    confirm = client.post("/api/v1/signup/confirm/", {"token": _link_token()}, format="json")
    assert confirm.status_code == 403


def test_the_setup_assistant_flag(make_client, company_x):
    owner = make_client(company_x, Role.OWNER)
    Company.objects.filter(id=company_x.id).update(setup_completed_at=None)
    assert owner.get("/api/v1/settings/company/").json()["setup_completed"] is False
    res = owner.patch("/api/v1/settings/company/", {"setup_completed": True}, format="json")
    assert res.status_code == 200 and res.json()["setup_completed"] is True
    company_x.refresh_from_db()
    assert company_x.setup_completed_at is not None


def test_legal_versions_are_public(client):
    data = client.get("/api/v1/signup/legal/").json()
    assert data["terms_version"] and data["trial_days"] == 14 and data["signup_enabled"]


@pytest.mark.parametrize(
    ("offer_range", "agents", "expected"),
    [
        ("general", 1, "gratuit"),
        ("general", 5, "gratuit"),
        ("general", 6, "starter"),
        ("general", 25, "starter"),
        ("general", 26, "equipe"),
        ("general", 100, "business"),
        ("general", 101, "business-plus"),
        ("general", 500, "enterprise"),
        ("general", 501, "sur-mesure"),
        ("education", 3, "gratuit"),
        ("education", 40, "equipe-education"),
        ("education", 900, "ecoles-publiques"),
    ],
)
def test_the_recommended_offer_follows_the_catalogue(offer_range, agents, expected):
    assert lifecycle.recommended_offer(offer_range, agents).code == expected


def _confirm(client, capture, **changes):
    _sign_up(client, capture, **changes)
    with capture(execute=True):
        client.post("/api/v1/signup/confirm/", {"token": _link_token()}, format="json")
    return lifecycle.state(Company.objects.get(legal_name=FORM["legal_name"]))


def test_a_small_team_still_tries_the_premium_offer(client, django_capture_on_commit_callbacks):
    state = _confirm(client, django_capture_on_commit_callbacks, expected_agents=3)
    assert state.status == lifecycle.Status.TRIAL and state.offer.code == "business"


def test_a_school_tries_its_education_offer(client, django_capture_on_commit_callbacks):
    state = _confirm(
        client, django_capture_on_commit_callbacks, offer_range="education", expected_agents=80
    )
    assert state.offer.code == "business-education"
    assert state.subscription.billing == "school_year"


def test_the_head_count_is_required(client):
    form = {k: v for k, v in FORM.items() if k != "expected_agents"}
    assert client.post("/api/v1/signup/", form, format="json").status_code == 400
