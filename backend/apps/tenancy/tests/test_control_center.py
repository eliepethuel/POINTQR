"""PointQR Control Center: overview, every account, every invoice and the platform audit trail."""

import uuid

import pytest
from rest_framework.test import APIClient

from apps.accounts.models import Role, User
from apps.accounts.tokens import issue_tokens
from apps.audit.models import AuditLog
from apps.tenancy.context import tenant_context
from tests import factories

pytestmark = pytest.mark.django_db


def _staff(role: str) -> APIClient:
    user = factories.make_user(None, username=f"cc-{role}-{uuid.uuid4().hex[:6]}")
    with tenant_context(None, platform=True):
        User.objects.filter(id=user.id).update(platform_role=role)
        user.refresh_from_db()
    client = APIClient()
    client.credentials(HTTP_AUTHORIZATION=f"Bearer {issue_tokens(user, mfa=True).access}")
    return client


def _order(owner: APIClient) -> dict:
    res = owner.post("/api/v1/billing/payments/order/", {"kind": "extra_site"}, format="json")
    assert res.status_code == 201, res.content
    return res.json()["payment"]


# --- overview ------------------------------------------------------------------------------


def test_the_overview_counts_the_whole_platform(company_x, company_y, make_client):
    make_client(company_x, Role.OWNER)
    make_client(company_y, Role.ADMIN)
    body = _staff("superadmin").get("/api/v1/platform/overview/").json()
    assert body["kpis"]["companies"] >= 2
    assert body["kpis"]["users"] >= 2
    assert len(body["signups_by_month"]) == 12
    assert body["finance"] is not None and len(body["finance"]["revenue_by_month"]) == 12
    assert {h["key"] for h in body["health"]} >= {"api", "database", "cache"}
    assert any(e["company"] == company_x.legal_name for e in body["activity"])


def test_support_sees_the_overview_without_money(company_x):
    body = _staff("support").get("/api/v1/platform/overview/").json()
    assert body["finance"] is None
    assert all(e["kind"] != "payment" for e in body["activity"])


def test_a_confirmed_payment_counts_as_revenue_of_the_month(company_x, make_client):
    owner = make_client(factories.CompanyFactory(subscription="gratuit"), Role.OWNER)
    payment = _order(owner)
    finance = _staff("finance")
    finance.post(f"/api/v1/platform/payments/{payment['id']}/confirm/", {}, format="json")
    money = finance.get("/api/v1/platform/overview/").json()["finance"]
    assert money["revenue_month_ttc"] >= payment["amount_ttc"]
    assert money["revenue_by_month"][-1]["payments"] >= 1


def test_company_users_never_reach_the_control_center(company_x, make_client):
    owner = make_client(company_x, Role.OWNER)
    assert owner.get("/api/v1/platform/overview/").status_code == 403
    assert owner.get("/api/v1/platform/users/").status_code == 403
    assert owner.get("/api/v1/platform/invoices/").status_code == 403
    assert owner.get("/api/v1/platform/audit/").status_code == 403


# --- every account -------------------------------------------------------------------------


def test_support_finds_an_account_in_any_company(company_x, company_y):
    factories.make_user(company_x, Role.ADMIN, username="awa-rh")
    factories.make_user(company_y, Role.ADMIN, username="koffi-rh")
    support = _staff("support")
    rows = support.get("/api/v1/platform/users/?search=awa").json()["results"]
    assert [r["username"] for r in rows] == ["awa-rh"]
    assert rows[0]["company"] == company_x.legal_name
    assert "password" not in rows[0]
    by_company = support.get(f"/api/v1/platform/users/?company={company_y.id}").json()
    assert {r["company"] for r in by_company["results"]} == {company_y.legal_name}


def test_finance_does_not_see_client_accounts():
    assert _staff("finance").get("/api/v1/platform/users/").status_code == 403


def test_blocking_needs_a_reason_and_is_audited(company_x):
    user = factories.make_user(company_x, Role.ADMIN, username="compromis")
    support = _staff("support")
    url = f"/api/v1/platform/users/{user.id}/block/"
    assert support.post(url, {}, format="json").status_code == 400
    res = support.post(url, {"reason": "Compte compromis signalé"}, format="json")
    assert res.status_code == 200, res.content
    assert res.json()["is_active"] is False
    with tenant_context(company_x.id):
        assert User.objects.get(id=user.id).is_active is False
        entry = AuditLog.objects.filter(action="platform.user_blocked").get()
    assert entry.after["reason"] == "Compte compromis signalé"
    assert entry.actor_label.startswith("Équipe PointQR")
    again = support.post(url, {"reason": "Encore une fois"}, format="json")
    assert again.status_code == 409
    back = support.post(
        f"/api/v1/platform/users/{user.id}/unblock/", {"reason": "Vérifié"}, format="json"
    )
    assert back.json()["is_active"] is True


def test_the_team_accounts_are_not_in_the_client_list():
    support = _staff("support")
    rows = support.get("/api/v1/platform/users/?search=cc-").json()["results"]
    assert rows == []


def test_ending_sessions_is_recorded(company_x):
    user = factories.make_user(company_x, Role.AGENT, username="perdu")
    issue_tokens(user, mfa=False)
    res = _staff("superadmin").post(
        f"/api/v1/platform/users/{user.id}/end-sessions/",
        {"reason": "Téléphone volé"},
        format="json",
    )
    assert res.status_code == 200 and res.json()["sessions_ended"] >= 1


# --- invoices and audit --------------------------------------------------------------------


def test_finance_lists_every_invoice_with_its_pdf(make_client):
    owner = make_client(factories.CompanyFactory(subscription="gratuit"), Role.OWNER)
    payment = _order(owner)
    finance = _staff("finance")
    finance.post(f"/api/v1/platform/payments/{payment['id']}/confirm/", {}, format="json")
    rows = finance.get(f"/api/v1/platform/invoices/?search={payment['reference']}").json()
    assert rows["count"] == 1 and rows["results"][0]["customer_name"]
    pdf = finance.get(
        f"/api/v1/platform/invoices/{rows['results'][0]['id']}/pdf/",
        HTTP_ACCEPT="application/pdf",
    )
    assert pdf.status_code == 200 and pdf.content.startswith(b"%PDF")
    assert _staff("support").get("/api/v1/platform/invoices/").status_code == 403


def test_the_super_administrator_reads_the_whole_audit_trail(company_x):
    admin = _staff("superadmin")
    admin.post(f"/api/v1/platform/companies/{company_x.id}/suspend/")
    rows = admin.get(f"/api/v1/platform/audit/?company={company_x.id}").json()["results"]
    assert rows and all(r["company"] == company_x.legal_name for r in rows)
    assert _staff("support").get("/api/v1/platform/audit/").status_code == 403


def test_accounts_sort_by_company(company_x, company_y):
    factories.make_user(company_y, Role.ADMIN, username="tri-y")
    for username, name in (("tri-x2", "Zoé"), ("tri-x1", "Ali")):
        user = factories.make_user(company_x, Role.ADMIN, username=username)
        with tenant_context(company_x.id):
            User.objects.filter(id=user.id).update(display_name=name)
    rows = (
        _staff("support")
        .get("/api/v1/platform/users/?search=tri-&ordering=company__legal_name")
        .json()["results"]
    )
    assert [r["company"] for r in rows] == sorted(r["company"] for r in rows)
    assert [r["username"] for r in rows] == ["tri-x1", "tri-x2", "tri-y"]


# --- the team member's own profile -----------------------------------------------------------


def test_a_team_member_edits_their_profile_and_password():
    user = factories.make_user(None, username=f"cc-profil-{uuid.uuid4().hex[:6]}")
    with tenant_context(None, platform=True):
        User.objects.filter(id=user.id).update(platform_role="support")
    client = APIClient()
    client.credentials(HTTP_AUTHORIZATION=f"Bearer {issue_tokens(user, mfa=True).access}")
    res = client.patch(
        "/api/v1/auth/profile/",
        {"display_name": "Awa Support", "email": "awa@pointqr.tech"},
        format="json",
    )
    assert res.status_code == 200, res.content
    body = res.json()
    assert body["display_name"] == "Awa Support" and body["platform_role"] == "support"
    url = "/api/v1/auth/password/change/"
    wrong = client.post(
        url,
        {"current_password": "mauvais", "new_password": "Nouveau-Mot-2026!"},
        format="json",
    )
    assert wrong.status_code == 400
    ok = client.post(
        url,
        {"current_password": factories.PASSWORD, "new_password": "Nouveau-Mot-2026!"},
        format="json",
    )
    assert ok.status_code == 204, ok.content
    with tenant_context(None, platform=True):
        assert User.objects.get(id=user.id).check_password("Nouveau-Mot-2026!")
