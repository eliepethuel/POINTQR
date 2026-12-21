"""Orders, payments, invoices, extra sites and full export (EF-61 to EF-64, RG-28, RG-31)."""

import io
import json
import uuid
import zipfile
from datetime import timedelta

import pytest
from django.test import override_settings
from django.utils import timezone
from rest_framework.test import APIClient

from apps.accounts.models import Role, User
from apps.accounts.tokens import issue_tokens
from apps.billing import providers
from apps.billing.models import Invoice, Payment
from apps.tenancy import lifecycle
from apps.tenancy.context import tenant_context
from tests import factories

pytestmark = pytest.mark.django_db


def _finance() -> APIClient:
    user = factories.make_user(None, username=f"finance-{uuid.uuid4().hex[:6]}")
    with tenant_context(None, platform=True):
        User.objects.filter(id=user.id).update(platform_role="finance")
        user.refresh_from_db()
    client = APIClient()
    client.credentials(HTTP_AUTHORIZATION=f"Bearer {issue_tokens(user, mfa=True).access}")
    return client


@pytest.fixture
def free_company():
    return factories.CompanyFactory(subscription="gratuit")


@pytest.fixture
def owner(free_company, make_client):
    return make_client(free_company, Role.OWNER)


def _order(owner, **body):
    return owner.post("/api/v1/billing/payments/order/", body, format="json")


def test_a_quote_adds_vat_to_the_price_ht(owner):
    q = owner.post(
        "/api/v1/billing/quote/",
        {"kind": "subscription", "offer": "starter", "months": 3},
        format="json",
    ).json()
    assert q["amount_ht"] == 74700 and q["vat"] == 13446 and q["amount_ttc"] == 88146


def test_the_annual_price_is_ten_months(owner):
    q = owner.post(
        "/api/v1/billing/quote/",
        {"kind": "subscription", "offer": "starter", "billing": "annual"},
        format="json",
    ).json()
    assert q["amount_ht"] == 249000 and q["months"] == 12


def test_the_pioneer_discount_applies_the_first_year(free_company, owner):
    sub = lifecycle.current_subscription(free_company)
    sub.pioneer_discount = True
    sub.save()
    q = owner.post(
        "/api/v1/billing/quote/", {"kind": "subscription", "offer": "business"}, format="json"
    ).json()
    assert q["discount"] == 29970 and q["amount_ht"] == 99900


def test_free_and_on_quote_offers_are_not_sold_online(owner):
    for code in ("gratuit", "sur-mesure"):
        res = owner.post(
            "/api/v1/billing/quote/", {"kind": "subscription", "offer": code}, format="json"
        )
        assert res.status_code == 422


def test_only_the_main_administrator_pays(free_company, make_client):
    admin = make_client(free_company, Role.ADMIN)
    assert _order(admin, kind="extra_site").status_code == 403


def test_a_transfer_is_activated_by_finance_with_an_invoice(free_company, owner):
    res = _order(owner, kind="subscription", offer="starter", months=1)
    assert res.status_code == 201, res.content
    body = res.json()
    assert body["payment"]["status"] == "pending" and body["transfer_details"]
    assert body["payment"]["reference"].startswith("PQR-")
    assert lifecycle.state(free_company).offer.code == "gratuit"  # nothing before payment

    payment_id = body["payment"]["id"]
    finance = _finance()
    pending = finance.get("/api/v1/platform/payments/?status=pending").json()["results"]
    assert payment_id in [p["id"] for p in pending]
    confirmed = finance.post(f"/api/v1/platform/payments/{payment_id}/confirm/", {}, format="json")
    assert confirmed.status_code == 200, confirmed.content
    number = confirmed.json()["number"]
    assert number.startswith(f"PQR-{timezone.localdate().year}-")

    state = lifecycle.state(free_company)  # RG-28: effective at once
    assert state.offer.code == "starter" and state.end_date is not None
    invoices = owner.get("/api/v1/billing/invoices/").json()["results"]
    assert [i["number"] for i in invoices] == [number]
    pdf = owner.get(
        f"/api/v1/billing/invoices/{invoices[0]['id']}/pdf/", HTTP_ACCEPT="application/pdf"
    )
    assert pdf.status_code == 200 and pdf.content.startswith(b"%PDF")


def test_invoice_numbers_follow_each_other(free_company, owner):
    finance = _finance()
    numbers = []
    for _ in range(2):
        pid = _order(owner, kind="extra_site").json()["payment"]["id"]
        numbers.append(finance.post(f"/api/v1/platform/payments/{pid}/confirm/").json()["number"])
    first, second = (int(n.rsplit("-", 1)[1]) for n in numbers)
    assert second == first + 1


def test_confirming_twice_changes_nothing(owner):
    finance = _finance()
    pid = _order(owner, kind="extra_site").json()["payment"]["id"]
    finance.post(f"/api/v1/platform/payments/{pid}/confirm/")
    again = finance.post(f"/api/v1/platform/payments/{pid}/confirm/")
    assert again.status_code == 200
    assert Invoice.objects.filter(payment_id=pid).count() == 1


def test_an_extra_site_raises_the_site_limit_for_its_period(free_company, owner):
    assert lifecycle.state(free_company).limits["sites"] == 1
    pid = _order(owner, kind="extra_site", quantity=2, months=1).json()["payment"]["id"]
    _finance().post(f"/api/v1/platform/payments/{pid}/confirm/")
    lifecycle.forget(free_company)
    assert lifecycle.state(free_company).limits["sites"] == 3
    later = timezone.localdate() + timedelta(days=40)
    assert lifecycle.state(free_company, later).limits["sites"] == 1


def test_extra_agents_raise_the_agent_limit_for_their_period(free_company, owner):
    """One more employee does not double the bill: 1,000 FCFA per agent per month."""
    q = owner.post(
        "/api/v1/billing/quote/",
        {"kind": "extra_agent", "quantity": 3, "months": 2},
        format="json",
    ).json()
    assert q["amount_ht"] == 6000 and q["discount"] == 0
    assert lifecycle.state(free_company).limits["agents"] == 5
    pid = _order(owner, kind="extra_agent", quantity=3, months=1).json()["payment"]["id"]
    _finance().post(f"/api/v1/platform/payments/{pid}/confirm/")
    lifecycle.forget(free_company)
    assert lifecycle.state(free_company).limits["agents"] == 8
    later = timezone.localdate() + timedelta(days=40)
    assert lifecycle.state(free_company, later).limits["agents"] == 5


def test_extra_sites_stay_capped_at_twenty(owner):
    res = owner.post(
        "/api/v1/billing/quote/", {"kind": "extra_site", "quantity": 21}, format="json"
    )
    assert res.status_code == 422 and res.json()["code"] == "invalid_quantity"


def test_a_downgrade_cannot_be_paid_while_usage_exceeds_it(make_client):
    company = factories.CompanyFactory(subscription="business")
    for _ in range(30):
        factories.AgentFactory(company=company)
    owner = make_client(company, Role.OWNER)
    res = _order(owner, kind="subscription", offer="starter")
    assert res.status_code == 409 and res.json()["code"] == "usage_exceeds_offer"


def test_a_client_with_extra_agents_can_renew_the_same_offer(make_client):
    company = factories.CompanyFactory(subscription="starter")
    owner = make_client(company, Role.OWNER)
    limit = lifecycle.state(company).limits["agents"]
    pid = _order(owner, kind="extra_agent", quantity=2, months=1).json()["payment"]["id"]
    invoice = _finance().post(f"/api/v1/platform/payments/{pid}/confirm/").json()
    assert invoice["label"] == "2 agent(s) supplémentaire(s)"
    for _ in range(limit + 2):
        factories.AgentFactory(company=company)
    res = _order(owner, kind="subscription", offer="starter")
    assert res.status_code == 201, res.content
    # One more agent than allowed since the order: the money received is honoured all the same.
    factories.AgentFactory(company=company)
    pid = res.json()["payment"]["id"]
    assert _finance().post(f"/api/v1/platform/payments/{pid}/confirm/").status_code == 200
    assert _order(owner, kind="subscription", offer="starter").status_code == 409


def test_mobile_money_is_closed_until_a_provider_is_set(owner):
    res = _order(owner, kind="extra_site", method="wave")
    assert res.status_code == 422 and res.json()["code"] == "provider_unavailable"


@override_settings(PAYMENT_PROVIDER="webhook", PAYMENT_WEBHOOK_SECRET="secret-de-test")
def test_a_signed_callback_activates_a_mobile_money_payment(free_company, owner, client):
    body = _order(owner, kind="subscription", offer="starter", method="orange_money").json()
    reference = body["payment"]["reference"]
    raw = json.dumps(
        {"reference": reference, "status": "paid", "provider_reference": "OM-42"}
    ).encode()

    forged = client.post(
        "/api/v1/billing/webhook/",
        raw,
        content_type="application/json",
        HTTP_X_POINTQR_SIGNATURE="0" * 64,
    )
    assert forged.status_code == 403

    res = client.post(
        "/api/v1/billing/webhook/",
        raw,
        content_type="application/json",
        HTTP_X_POINTQR_SIGNATURE=providers.sign(raw),
    )
    assert res.status_code == 200
    payment = Payment.objects.get(reference=reference)
    assert payment.status == "paid" and payment.provider_reference == "OM-42"
    assert lifecycle.state(free_company).offer.code == "starter"


def test_an_expired_company_can_still_pay(free_company, owner):
    company = factories.CompanyFactory(subscription="starter")
    sub = lifecycle.current_subscription(company)
    sub.end_date = timezone.localdate() - timedelta(days=60)
    sub.save()
    lifecycle.forget(company)
    from tests.factories import make_user

    expired_owner = APIClient()
    user = make_user(company, Role.OWNER)
    expired_owner.credentials(HTTP_AUTHORIZATION=f"Bearer {issue_tokens(user, mfa=True).access}")
    res = _order(expired_owner, kind="subscription", offer="starter")
    assert res.status_code == 201, res.content


def test_the_main_administrator_exports_all_the_data(
    free_company, owner, make_client, django_capture_on_commit_callbacks
):
    factories.AgentFactory(company=free_company, last_name="EXPORTE")
    with django_capture_on_commit_callbacks(execute=True):
        res = owner.post("/api/v1/reports/", {"kind": "full_export"}, format="json")
    assert res.status_code == 201, res.content
    from apps.reports.models import ReportJob

    with tenant_context(free_company.id):
        job = ReportJob.objects.get(id=res.json()["id"])
        assert job.status == "done", job.error
        archive = zipfile.ZipFile(io.BytesIO(job.file.read()))
    names = set(archive.namelist())
    assert {"agents.csv", "pointages.csv", "journal_audit.csv", "LISEZMOI.txt"} <= names
    assert "EXPORTE" in archive.read("agents.csv").decode("utf-8-sig")
    assert "password" not in archive.read("comptes.csv").decode("utf-8-sig")

    admin = make_client(free_company, Role.ADMIN)
    assert admin.post("/api/v1/reports/", {"kind": "full_export"}, format="json").status_code == 403
