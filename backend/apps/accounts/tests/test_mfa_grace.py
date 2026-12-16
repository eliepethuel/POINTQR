"""A new company administrator may postpone the second factor for MFA_GRACE_DAYS (« Plus tard »).

The code is only asked at sign-in: once signed in, the session lasts (refresh rotation).
"""

from datetime import timedelta

import pytest
from django.test import override_settings
from django.urls import reverse
from django.utils import timezone
from rest_framework.test import APIClient

from apps.accounts.models import Role, User
from apps.accounts.services import mfa_grace_until
from apps.accounts.tests.test_auth import _code
from apps.audit.models import AuditLog
from apps.tenancy.context import tenant_context
from apps.tenancy.resolver import REFRESH_COOKIE
from tests.factories import PASSWORD, make_user

pytestmark = pytest.mark.django_db
LOGIN = reverse("v1:auth:login")
SKIP = reverse("v1:auth:mfa-skip")
SETUP = reverse("v1:auth:mfa-setup")
VERIFY = reverse("v1:auth:mfa-verify")
REFRESH = reverse("v1:auth:refresh")
AGENTS = reverse("v1:agent-list")


def _login(client: APIClient) -> dict:
    res = client.post(LOGIN, {"company_code": "MINX", "username": "rh", "password": PASSWORD})
    assert res.status_code == 200, res.content
    return res.json()


def _age(user: User, days: int) -> None:
    with tenant_context(user.company_id):
        User.objects.filter(id=user.id).update(created_at=timezone.now() - timedelta(days=days))
        user.refresh_from_db()


def test_a_new_administrator_may_sign_in_later_with_the_code(company_x):
    make_user(company_x, Role.OWNER, username="rh")
    client = APIClient()
    body = _login(client)
    assert body["step"] == "mfa_setup"
    assert body["skip_until"]

    res = client.post(SKIP, {"mfa_token": body["mfa_token"]})
    assert res.status_code == 200, res.content
    assert res.json()["user"]["mfa_enabled"] is False
    assert res.json()["user"]["mfa_setup_due"]
    admin = APIClient(HTTP_AUTHORIZATION=f"Bearer {res.json()['access']}")
    assert admin.get(AGENTS).status_code == 200

    # The session lasts: a silent refresh keeps the delay, without asking for a code.
    refreshed = client.post(REFRESH)
    assert refreshed.status_code == 200, refreshed.content
    again = APIClient(HTTP_AUTHORIZATION=f"Bearer {refreshed.json()['access']}")
    assert again.get(AGENTS).status_code == 200
    with tenant_context(company_x.id):
        assert AuditLog.objects.filter(action="auth.login", after={"mfa": "reporté"}).exists()


def test_after_the_delay_the_code_is_required(company_x):
    user = make_user(company_x, Role.OWNER, username="rh")
    _age(user, 8)
    client = APIClient()
    body = _login(client)
    assert body["step"] == "mfa_setup"
    assert "skip_until" not in body
    res = client.post(SKIP, {"mfa_token": body["mfa_token"]})
    assert res.status_code == 403
    assert res.json()["code"] == "mfa_setup_required"


def test_a_session_opened_during_the_delay_ends_with_it(company_x):
    user = make_user(company_x, Role.OWNER, username="rh")
    client = APIClient()
    client.post(SKIP, {"mfa_token": _login(client)["mfa_token"]})
    _age(user, 8)
    res = client.post(REFRESH)
    assert res.status_code == 401
    assert res.json()["code"] == "mfa_setup_required"


def test_enabling_it_from_the_banner_signs_in_with_the_second_factor(company_x):
    user = make_user(company_x, Role.OWNER, username="rh")
    client = APIClient()
    skipped = client.post(SKIP, {"mfa_token": _login(client)["mfa_token"]}).json()
    admin = APIClient(HTTP_AUTHORIZATION=f"Bearer {skipped['access']}")

    setup = admin.post(SETUP)
    assert setup.status_code == 200, setup.content
    assert setup.json()["otpauth_url"].startswith("otpauth://totp/PointQR")
    ok = client.post(VERIFY, {"mfa_token": setup.json()["mfa_token"], "code": _code(user)})
    assert ok.status_code == 200, ok.content
    assert ok.json()["user"]["mfa_enabled"] is True
    assert ok.json()["user"]["mfa_setup_due"] is None
    # From now on the usual sign-in: the code, no « Plus tard ».
    assert _login(APIClient())["step"] == "mfa_required"
    assert admin.post(SETUP).json()["code"] == "mfa_enabled"


def test_a_token_without_mfa_nor_delay_stays_refused(company_x, make_client):
    client = make_client(company_x, Role.ADMIN, mfa=False)
    assert client.get(AGENTS).status_code == 403


def test_the_pointqr_team_never_gets_a_delay():
    team = make_user(None, username="equipe")
    assert mfa_grace_until(team) is None


@override_settings(MFA_GRACE_DAYS=0)
def test_the_delay_can_be_turned_off(company_x):
    make_user(company_x, Role.OWNER, username="rh")
    assert "skip_until" not in _login(APIClient())


def test_the_refresh_cookie_is_kept_after_skipping(company_x):
    make_user(company_x, Role.OWNER, username="rh")
    client = APIClient()
    res = client.post(SKIP, {"mfa_token": _login(client)["mfa_token"]})
    assert res.cookies[REFRESH_COOKIE]["httponly"]
