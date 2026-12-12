"""Getting an account back: forgotten password, reset by an administrator, lost authenticator."""

import uuid
from urllib.parse import parse_qs, urlparse

import pytest
from django.core import mail
from django_otp.plugins.otp_totp.models import TOTPDevice
from rest_framework.test import APIClient

from apps.accounts.models import Role, User
from apps.accounts.tokens import issue_tokens
from apps.audit.models import AuditLog
from apps.tenancy.context import tenant_context
from conftest import client_for
from tests import factories

pytestmark = pytest.mark.django_db
NEW_PASSWORD = "Nouveau-mot-de-passe-2026"


def _token(link: str) -> str:
    return parse_qs(urlparse(link).query)["jeton"][0]


def _account(company, *roles, email="aya@example.ci", username=None):
    user = factories.make_user(company, *roles, username=username)
    with tenant_context(company.id):
        User.objects.filter(id=user.id).update(email=email)
        user.refresh_from_db()
    return user


def _forgot(identifier, code="MINX"):
    return APIClient().post(
        "/api/v1/auth/password/forgot/",
        {"company_code": code, "identifier": identifier},
        format="json",
    )


def _set_password(token, password=NEW_PASSWORD):
    return APIClient().post(
        "/api/v1/auth/activation/",
        {"company_code": "MINX", "token": token, "password": password},
        format="json",
    )


# --- forgotten password ----------------------------------------------------------------------


def test_a_forgotten_password_is_replaced_with_the_emailed_link(
    company_x, django_capture_on_commit_callbacks
):
    user = _account(company_x, Role.AGENT, username="mx0042")
    old_refresh = issue_tokens(user, mfa=False).refresh
    with django_capture_on_commit_callbacks(execute=True):
        assert _forgot("aya@example.ci").status_code == 202
    assert len(mail.outbox) == 1
    link = next(w for w in mail.outbox[0].body.split() if "/activation?" in w)

    res = _set_password(_token(link))
    assert res.status_code == 200, res.content
    signed_in = APIClient().post(
        "/api/v1/auth/login/",
        {"company_code": "MINX", "username": "mx0042", "password": NEW_PASSWORD},
        format="json",
    )
    assert signed_in.status_code == 200, signed_in.content
    # The other sessions are closed, and the link served once.
    stale = APIClient()
    stale.cookies["pq_refresh"] = old_refresh
    assert stale.post("/api/v1/auth/refresh/").status_code == 401
    assert _set_password(_token(link), "Encore-un-autre-2026").status_code == 400
    with tenant_context(company_x.id):
        actions = set(AuditLog.objects.values_list("action", flat=True))
    assert {"auth.password_reset_requested", "auth.password_changed"} <= actions


def test_the_answer_never_tells_whether_an_account_exists(
    company_x, django_capture_on_commit_callbacks
):
    _account(company_x, Role.AGENT, email="")  # an account without an e-mail
    with django_capture_on_commit_callbacks(execute=True):
        answers = [
            _forgot("personne@example.ci"),
            _forgot("aya@example.ci", code="INCONNU"),
            _forgot("user-sans-email"),
        ]
    assert [r.status_code for r in answers] == [202, 202, 202]
    assert mail.outbox == []


def test_repeated_requests_do_not_flood_the_mailbox(company_x, django_capture_on_commit_callbacks):
    _account(company_x, Role.AGENT)
    with django_capture_on_commit_callbacks(execute=True):
        _forgot("aya@example.ci")
        _forgot("aya@example.ci")
    assert len(mail.outbox) == 1


def test_an_administrator_keeps_the_second_factor_after_a_new_password(
    company_x, django_capture_on_commit_callbacks
):
    admin = _account(company_x, Role.ADMIN, username="rh")
    with tenant_context(company_x.id):
        TOTPDevice.objects.create(user=admin, name="PointQR", confirmed=True)
    with django_capture_on_commit_callbacks(execute=True):
        _forgot("rh")
    link = next(w for w in mail.outbox[0].body.split() if "/activation?" in w)
    assert _set_password(_token(link)).json() == {"step": "activated"}
    login = APIClient().post(
        "/api/v1/auth/login/",
        {"company_code": "MINX", "username": "rh", "password": NEW_PASSWORD},
        format="json",
    )
    assert login.json()["step"] == "mfa_required"


# --- reset by an administrator ---------------------------------------------------------------


def test_an_administrator_resets_an_agent_without_email(company_x, hr_x):
    agent = _account(company_x, Role.AGENT, email="")
    res = hr_x.post(f"/api/v1/users/{agent.id}/reset-password/")
    assert res.status_code == 200, res.content
    body = res.json()
    assert body["sent_to"] == "" and "/activation?entreprise=MINX&jeton=" in body["link"]
    assert _set_password(_token(body["link"])).status_code == 200


def test_the_main_administrator_is_protected(company_x, hr_x):
    owner = _account(company_x, Role.OWNER, username="patron")
    res = hr_x.post(f"/api/v1/users/{owner.id}/reset-password/")
    assert res.status_code == 403 and res.json()["code"] == "owner_protected"


def test_only_the_main_administrator_resets_another_administrator(company_x, hr_x, admin_x):
    other = _account(company_x, Role.ADMIN, username=f"rh-{uuid.uuid4().hex[:4]}")
    assert hr_x.post(f"/api/v1/users/{other.id}/reset-password/").status_code == 403
    assert admin_x.post(f"/api/v1/users/{other.id}/reset-password/").status_code == 200


# --- lost authenticator ----------------------------------------------------------------------


def test_the_main_administrator_resets_a_secondary_administrators_second_factor(
    company_x, admin_x, hr_x
):
    secondary = _account(company_x, Role.ADMIN, username="adjoint")
    with tenant_context(company_x.id):
        TOTPDevice.objects.create(user=secondary, name="PointQR", confirmed=True)
    assert hr_x.post(f"/api/v1/users/{secondary.id}/reset-mfa/").status_code == 403
    assert admin_x.post(f"/api/v1/users/{secondary.id}/reset-mfa/").status_code == 204
    with tenant_context(company_x.id):
        assert not TOTPDevice.objects.filter(user=secondary).exists()
        assert AuditLog.objects.filter(action="auth.mfa_reset").exists()
    login = APIClient().post(
        "/api/v1/auth/login/",
        {"company_code": "MINX", "username": "adjoint", "password": factories.PASSWORD},
        format="json",
    )
    assert login.json()["step"] == "mfa_setup"  # a new phone is enrolled


def test_pointqr_support_resets_the_owners_second_factor_with_a_reason(company_x):
    owner = _account(company_x, Role.OWNER, username="patron")
    with tenant_context(company_x.id):
        TOTPDevice.objects.create(user=owner, name="PointQR", confirmed=True)
    staff = factories.make_user(None, username=f"support-{uuid.uuid4().hex[:6]}")
    with tenant_context(None, platform=True):
        User.objects.filter(id=staff.id).update(platform_role="support")
        staff.refresh_from_db()
    support = client_for(staff)
    url = f"/api/v1/platform/companies/{company_x.id}/reset-mfa/"
    assert (
        support.post(url, {"user": str(owner.id), "reason": "x"}, format="json").status_code == 400
    )
    res = support.post(
        url, {"user": str(owner.id), "reason": "Téléphone perdu, identité vérifiée"}, format="json"
    )
    assert res.status_code == 204, res.content
    with tenant_context(company_x.id):
        assert not TOTPDevice.objects.filter(user=owner).exists()
        log = AuditLog.objects.get(action="auth.mfa_reset")
    assert log.actor_label.startswith("Équipe PointQR")
    assert log.after["reason"] == "Téléphone perdu, identité vérifiée"


# --- direct password change from the accounts page -------------------------------------------


def test_a_secondary_administrator_cannot_take_over_the_main_administrator(company_x, hr_x):
    owner = _account(company_x, Role.OWNER, username="patron")
    for body in (
        {"password": "Prise-de-controle-2026"},
        {"email": "pirate@example.ci"},
        {"display_name": "Autre nom"},
    ):
        res = hr_x.patch(f"/api/v1/users/{owner.id}/", body, format="json")
        assert res.status_code == 403, (body, res.content)
    with tenant_context(company_x.id):
        owner.refresh_from_db()
    assert owner.check_password(factories.PASSWORD) and owner.email == "aya@example.ci"


def test_a_password_typed_by_an_administrator_follows_the_rules_and_ends_sessions(company_x, hr_x):
    agent = _account(company_x, Role.AGENT, username="mx0050")
    refresh = issue_tokens(agent, mfa=False).refresh
    weak = hr_x.patch(f"/api/v1/users/{agent.id}/", {"password": "1234567890"}, format="json")
    assert weak.status_code == 400
    ok = hr_x.patch(f"/api/v1/users/{agent.id}/", {"password": NEW_PASSWORD}, format="json")
    assert ok.status_code == 200, ok.content
    stale = APIClient()
    stale.cookies["pq_refresh"] = refresh
    assert stale.post("/api/v1/auth/refresh/").status_code == 401
