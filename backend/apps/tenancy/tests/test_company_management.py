"""PointQR console: editing and deleting a client company (super-administrator)."""

import uuid

import pytest
from django.db import connection
from django.utils import timezone
from rest_framework.test import APIClient

from apps.accounts.models import Role, User
from apps.accounts.tokens import issue_tokens
from apps.attendance.models import CheckIn
from apps.audit.models import AuditLog
from apps.audit.services import record
from apps.billing.models import Invoice, Payment
from apps.organization.models import Agent
from apps.tenancy.context import tenant_context
from apps.tenancy.models import Company
from tests import factories

pytestmark = pytest.mark.django_db


def _staff(role: str = "superadmin") -> APIClient:
    user = factories.make_user(None, username=f"equipe-{role}-{uuid.uuid4().hex[:6]}")
    with tenant_context(None, platform=True):
        User.objects.filter(id=user.id).update(platform_role=role)
        user.refresh_from_db()
    client = APIClient()
    client.credentials(HTTP_AUTHORIZATION=f"Bearer {issue_tokens(user, mfa=True).access}")
    return client


def _populate(company: Company) -> None:
    """A company in use: an administrator, an agent with an account and a check-in, a log."""
    site = factories.SiteFactory(company=company)
    agent = factories.AgentFactory(company=company, site=site)
    factories.make_user(company, Role.OWNER)
    factories.make_user(company, Role.AGENT, agent=agent)
    with tenant_context(company.id):
        now = timezone.now()
        CheckIn.objects.create(
            company=company,
            agent=agent,
            site=site,
            direction="in",
            mode="C",
            trust="medium",
            server_ts=now,
            effective_ts=now,
            result="accepted",
        )
        record("test.event", agent)


def _delete(client: APIClient, company: Company, **body: str) -> object:
    data = {"confirm_code": company.code, "reason": "Espace de test à retirer", **body}
    return client.post(f"/api/v1/platform/companies/{company.id}/delete/", data, format="json")


def _suspend(company: Company) -> None:
    Company.objects.filter(id=company.id).update(status=Company.Status.SUSPENDED)
    company.refresh_from_db()


# --- editing ---------------------------------------------------------------------------------


def test_the_team_edits_a_company_and_the_change_is_audited(company_x):
    res = _staff().patch(
        f"/api/v1/platform/companies/{company_x.id}/",
        {"legal_name": "Ministère X rénové", "code": "minx2", "contact_phone": "0700000000"},
        format="json",
    )
    assert res.status_code == 200, res.content
    company_x.refresh_from_db()
    assert (company_x.legal_name, company_x.code) == ("Ministère X rénové", "MINX2")
    with tenant_context(company_x.id):
        log = AuditLog.objects.get(action="company.updated")
    assert log.before["legal_name"] == "Ministère X"
    assert log.after["code"] == "MINX2"


def test_a_code_already_used_is_refused(company_x, company_y):
    res = _staff().patch(
        f"/api/v1/platform/companies/{company_x.id}/", {"code": company_y.code}, format="json"
    )
    assert res.status_code == 400


def test_the_status_is_not_changed_by_an_edit(company_x):
    _staff().patch(
        f"/api/v1/platform/companies/{company_x.id}/", {"status": "suspended"}, format="json"
    )
    company_x.refresh_from_db()
    assert company_x.status == Company.Status.ACTIVE


def test_support_cannot_edit_or_delete(company_x):
    support = _staff("support")
    url = f"/api/v1/platform/companies/{company_x.id}/"
    assert support.patch(url, {"legal_name": "Autre"}, format="json").status_code == 403
    _suspend(company_x)
    assert _delete(support, company_x).status_code == 403
    assert support.get(f"{url}deletion-preview/").status_code == 403


# --- deleting --------------------------------------------------------------------------------


def test_an_active_company_must_be_suspended_first(company_x):
    admin = _staff()
    preview = admin.get(f"/api/v1/platform/companies/{company_x.id}/deletion-preview/").json()
    assert preview["deletable"] is False
    assert _delete(admin, company_x).status_code == 409
    assert Company.objects.filter(id=company_x.id).exists()


def test_the_code_must_be_typed_again(company_x):
    _suspend(company_x)
    res = _delete(_staff(), company_x, confirm_code="AUTRE")
    assert res.status_code == 422
    assert res.json()["code"] == "confirmation_mismatch"
    assert Company.objects.filter(id=company_x.id).exists()


def test_deleting_removes_every_row_of_the_company_and_nothing_else(company_x, company_y):
    _populate(company_x)
    _populate(company_y)
    _suspend(company_x)
    admin = _staff()

    preview = admin.get(f"/api/v1/platform/companies/{company_x.id}/deletion-preview/").json()
    assert preview["deletable"] is True
    assert (preview["agents"], preview["checkins"], preview["accounts"]) == (1, 1, 2)

    res = _delete(admin, company_x)
    assert res.status_code == 200, res.content
    assert res.json()["code"] == "MINX"

    assert not Company.objects.filter(id=company_x.id).exists()
    with connection.cursor() as cursor:  # owner role: raw rows, whatever the tenant
        for table in (
            "accounts_user",
            "organization_agent",
            "attendance_checkin",
            "audit_auditlog",
        ):
            sql = f"SELECT count(*) FROM {table} WHERE company_id = %s"  # noqa: S608
            cursor.execute(sql, [company_x.id])
            assert cursor.fetchone()[0] == 0, table
    with tenant_context(company_y.id):
        assert Agent.objects.count() == 1
        assert CheckIn.objects.count() == 1
    with tenant_context(None, platform=True):
        log = AuditLog.objects.get(action="company.deleted")
    assert log.company_id is None
    assert log.before["code"] == "MINX"
    assert log.after["reason"] == "Espace de test à retirer"


def test_invoices_are_kept_without_the_company(company_x):
    payment = Payment.objects.create(
        company=company_x,
        reference="PQR-TEST-1",
        kind="subscription",
        amount_ht=9900,
        vat_rate="0.18",
        vat=1782,
        amount_ttc=11682,
        method="transfer",
        status="paid",
    )
    invoice = Invoice.objects.create(
        company=company_x,
        payment=payment,
        number="F-TEST-0001",
        period_start=timezone.localdate(),
        period_end=timezone.localdate(),
        label="Starter",
        customer={"legal_name": company_x.legal_name, "code": company_x.code},
        amount_ht=9900,
        vat_rate="0.18",
        vat=1782,
        amount_ttc=11682,
    )
    Payment.objects.create(
        company=company_x,
        reference="PQR-TEST-2",
        kind="extra_site",
        amount_ht=5000,
        vat_rate="0.18",
        vat=900,
        amount_ttc=5900,
        method="transfer",
    )
    _suspend(company_x)

    res = _delete(_staff(), company_x)
    assert res.status_code == 200, res.content
    assert res.json()["invoices_kept"] == 1
    invoice.refresh_from_db()
    payment.refresh_from_db()
    assert invoice.company_id is None and payment.company_id is None
    assert not Payment.objects.filter(reference="PQR-TEST-2").exists()

    rows = _staff("finance").get("/api/v1/platform/payments/").json()["results"]
    assert [r["company_name"] for r in rows] == ["Ministère X"]


def test_two_companies_are_deleted_in_one_transaction(company_x, company_y):
    """A script (or a test) may delete several companies before committing."""
    from apps.tenancy import purge

    for company in (company_x, company_y):
        _populate(company)
        _suspend(company)
    for company in (company_x, company_y):
        purge.delete_company(company, actor=None, confirm_code=company.code, reason="Nettoyage")
    assert not Company.objects.filter(id__in=[company_x.id, company_y.id]).exists()
