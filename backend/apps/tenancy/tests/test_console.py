"""PointQR team console: editor roles, support access, grace and capacity (EF-46 to EF-49)."""

import uuid
from datetime import timedelta

import pytest
from django.utils import timezone
from rest_framework.test import APIClient

from apps.accounts.models import Role, User
from apps.accounts.tokens import issue_tokens
from apps.audit.models import AuditLog
from apps.tenancy import lifecycle
from apps.tenancy.context import tenant_context
from apps.tenancy.models import SupportAccess
from tests import factories

pytestmark = pytest.mark.django_db


def _staff(role: str) -> APIClient:
    user = factories.make_user(None, username=f"equipe-{role}-{uuid.uuid4().hex[:6]}")
    with tenant_context(None, platform=True):
        User.objects.filter(id=user.id).update(platform_role=role)
        user.refresh_from_db()
    client = APIClient()
    client.credentials(HTTP_AUTHORIZATION=f"Bearer {issue_tokens(user, mfa=True).access}")
    return client


def _support_client(token: str) -> APIClient:
    client = APIClient()
    client.credentials(HTTP_AUTHORIZATION=f"Bearer {token}")
    return client


# --- roles (EF-49) ---------------------------------------------------------------------------


def test_support_helps_but_does_not_sell(company_x):
    support = _staff("support")
    assert support.get("/api/v1/platform/companies/").status_code == 200
    assert support.get(f"/api/v1/platform/companies/{company_x.id}/overview/").status_code == 200
    offer = {"offer": "starter", "end_date": "2027-12-31"}
    url = f"/api/v1/platform/companies/{company_x.id}/change-offer/"
    assert support.post(url, offer, format="json").status_code == 403
    assert support.post(f"/api/v1/platform/companies/{company_x.id}/suspend/").status_code == 403
    assert support.get("/api/v1/platform/renewals/").status_code == 403


def test_finance_follows_renewals_without_client_data(company_x):
    finance = _staff("finance")
    sub = lifecycle.current_subscription(company_x)
    sub.end_date = timezone.localdate() + timedelta(days=10)
    sub.save()
    rows = finance.get("/api/v1/platform/renewals/").json()
    assert any(r["company"] == company_x.legal_name and r["days_left"] == 10 for r in rows)
    assert finance.get(f"/api/v1/platform/companies/{company_x.id}/overview/").status_code == 403
    url = f"/api/v1/platform/companies/{company_x.id}/support-access/"
    assert finance.post(url, {"reason": "Je veux regarder"}, format="json").status_code == 403


def test_only_a_super_administrator_manages_the_team():
    admin = _staff("superadmin")
    body = {
        "username": "awa-support",
        "display_name": "Awa",
        "platform_role": "support",
        "password": "Equipe-PointQR-2026",
    }
    res = admin.post("/api/v1/platform/team/", body, format="json")
    assert res.status_code == 201, res.content
    assert _staff("support").get("/api/v1/platform/team/").status_code == 403


def test_company_users_never_reach_the_console(admin_x):
    assert admin_x.get("/api/v1/platform/companies/").status_code == 403


# --- support access (EF-48, R20) -------------------------------------------------------------


def _open(company, **body):
    support = _staff("support")
    url = f"/api/v1/platform/companies/{company.id}/support-access/"
    return support.post(
        url, {"reason": "Le client ne voit pas ses pointages", **body}, format="json"
    )


def test_a_support_access_reads_the_client_space_and_is_in_its_audit_log(company_x):
    factories.AgentFactory(company=company_x, last_name="VISIBLE")
    res = _open(company_x, minutes=30)
    assert res.status_code == 201, res.content
    client = _support_client(res.json()["token"])
    me = client.get("/api/v1/auth/me/").json()
    assert (
        me["roles"] == ["admin"]
        and me["support_ends_at"]
        and me["company"]["code"] == company_x.code
    )
    agents = client.get("/api/v1/agents/")
    assert agents.status_code == 200 and "VISIBLE" in agents.content.decode()
    with tenant_context(company_x.id):
        assert AuditLog.objects.filter(action="support.access_opened").exists()


def test_a_support_access_writes_nothing(company_x):
    client = _support_client(_open(company_x).json()["token"])
    body = {"employee_number": "X1", "last_name": "A", "first_names": "B"}
    res = client.post("/api/v1/agents/", body, format="json")
    assert res.status_code == 403 and res.json()["code"] == "support_read_only"


def test_a_support_access_needs_a_reason_and_lasts_one_hour_at_most(company_x):
    assert _open(company_x, reason="court").status_code == 400
    assert _open(company_x, minutes=120).status_code == 400


def test_a_support_access_stops_when_ended_or_expired(company_x):
    opened = _open(company_x).json()
    client = _support_client(opened["token"])
    assert client.post("/api/v1/auth/support/end/").status_code == 204
    res = client.get("/api/v1/agents/")
    assert res.status_code == 401 and res.json()["code"] == "support_access_ended"
    with tenant_context(company_x.id):
        assert AuditLog.objects.filter(action="support.access_ended").exists()

    other = _open(company_x).json()
    SupportAccess.objects.filter(id=other["id"]).update(expires_at=timezone.now())
    assert _support_client(other["token"]).get("/api/v1/agents/").status_code == 401


def test_a_support_token_does_not_open_the_console(company_x):
    client = _support_client(_open(company_x).json()["token"])
    assert client.get("/api/v1/platform/companies/").status_code == 403


# --- grace, capacity, owner (EF-47) ---------------------------------------------------------


def test_a_granted_grace_delays_read_only(company_x):
    admin = _staff("superadmin")
    end = timezone.localdate() - timedelta(days=20)
    sub = lifecycle.current_subscription(company_x)
    sub.end_date = end
    sub.save()
    lifecycle.forget(company_x)
    assert lifecycle.state(company_x).read_only
    body = {
        "reason": "Virement en cours de traitement",
        "grace_until": str(end + timedelta(days=40)),
    }
    res = admin.post(f"/api/v1/platform/companies/{company_x.id}/grant/", body, format="json")
    assert res.status_code == 200, res.content
    assert lifecycle.state(company_x).status == lifecycle.Status.GRACE


def test_a_temporary_capacity_raises_the_limit_until_its_date():
    company = factories.CompanyFactory(subscription="gratuit")
    admin = _staff("superadmin")
    until = timezone.localdate() + timedelta(days=30)
    body = {
        "reason": "Rentrée scolaire, en attente du bon",
        "bonus_agents": 10,
        "bonus_until": str(until),
    }
    assert (
        admin.post(
            f"/api/v1/platform/companies/{company.id}/grant/", body, format="json"
        ).status_code
        == 200
    )
    assert lifecycle.state(company).limits["agents"] == 15
    assert lifecycle.state(company, until + timedelta(days=1)).limits["agents"] == 5


def test_the_team_changes_the_main_administrator_on_a_verified_request(company_x):
    owner = factories.make_user(company_x, Role.OWNER, username="ancien")
    successor = factories.make_user(company_x, Role.ADMIN, username="successeur")
    admin = _staff("superadmin")
    body = {"user": str(successor.id), "reason": "Courrier signé du directeur général reçu"}
    res = admin.post(
        f"/api/v1/platform/companies/{company_x.id}/change-owner/", body, format="json"
    )
    assert res.status_code == 204, res.content
    with tenant_context(company_x.id):
        assert User.objects.get(id=successor.id).roles == [Role.OWNER]
        assert User.objects.get(id=owner.id).roles == [Role.ADMIN]
        assert AuditLog.objects.filter(action="company.owner_reassigned").exists()


def test_support_unlocks_an_account(company_x):
    support = _staff("support")
    res = support.post(
        f"/api/v1/platform/companies/{company_x.id}/unlock/", {"username": "awa"}, format="json"
    )
    assert res.status_code == 204
