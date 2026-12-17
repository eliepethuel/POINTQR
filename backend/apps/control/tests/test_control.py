"""Control Center phases 1 to 3: alerts, roles, search, support, announcements, technical,
payments, partners and codes, settings, public site, retention and financial report."""

import json
import uuid

import pytest
from django.core.cache import cache
from django.test import override_settings
from rest_framework.test import APIClient

from apps.accounts.models import Role, User
from apps.accounts.tokens import issue_tokens
from apps.billing import providers
from apps.billing.models import Payment, PromoCode, WebhookEvent
from apps.control.models import SupportTicket
from apps.control.services import SETTINGS_CACHE
from apps.notifications.models import Notification
from apps.tenancy.context import tenant_context
from tests import factories

pytestmark = pytest.mark.django_db


@pytest.fixture(autouse=True)
def _fresh_settings():
    cache.delete(SETTINGS_CACHE)
    yield
    cache.delete(SETTINGS_CACHE)


def _staff(role: str = "superadmin") -> APIClient:
    user = factories.make_user(None, username=f"cc3-{role}-{uuid.uuid4().hex[:6]}")
    with tenant_context(None, platform=True):
        User.objects.filter(id=user.id).update(platform_role=role, email=f"{role}@pointqr.tech")
        user.refresh_from_db()
    client = APIClient()
    client.credentials(HTTP_AUTHORIZATION=f"Bearer {issue_tokens(user, mfa=True).access}")
    client.user = user  # type: ignore[attr-defined]
    return client


# --- phase 1: alerts, roles, search --------------------------------------------------------


def test_an_alert_is_followed_until_the_situation_changes(company_x):
    factories.CompanyFactory(status="suspended")
    admin = _staff()
    alert = next(
        a
        for a in admin.get("/api/v1/platform/overview/").json()["alerts"]
        if a["key"] == "suspended"
    )
    assert alert["status"] == "new"
    res = admin.post(
        "/api/v1/platform/alerts/status/",
        {"key": "suspended", "title": alert["title"], "status": "in_progress", "note": "Relancé"},
        format="json",
    )
    assert res.status_code == 204
    again = next(
        a
        for a in admin.get("/api/v1/platform/overview/").json()["alerts"]
        if a["key"] == "suspended"
    )
    assert again["status"] == "in_progress" and again["note"] == "Relancé"
    factories.CompanyFactory(status="suspended")  # one more: the alert is new again
    changed = next(
        a
        for a in admin.get("/api/v1/platform/overview/").json()["alerts"]
        if a["key"] == "suspended"
    )
    assert changed["status"] == "new"
    history = admin.get("/api/v1/platform/alerts/history/").json()
    assert history[0]["note"] == "Relancé"


def test_technical_and_auditor_roles_see_their_part():
    tech, auditor = _staff("tech"), _staff("auditor")
    assert tech.get("/api/v1/platform/monitoring/").status_code == 200
    assert tech.get("/api/v1/platform/backups/").status_code == 200
    assert tech.get("/api/v1/platform/audit/").status_code == 403
    assert auditor.get("/api/v1/platform/audit/").status_code == 200
    assert auditor.get("/api/v1/platform/monitoring/").status_code == 403
    assert auditor.post("/api/v1/platform/announcements/", {}, format="json").status_code == 403


def test_the_global_search_respects_the_role(company_x):
    factories.make_user(company_x, Role.ADMIN, username="mariam-rh")
    support = _staff("support").get("/api/v1/platform/search/?q=mari").json()
    assert any(r["kind"] == "user" for r in support)
    assert any(
        r["kind"] == "company"
        for r in _staff("finance").get("/api/v1/platform/search/?q=Minist").json()
    )
    assert all(
        r["kind"] != "user" for r in _staff("finance").get("/api/v1/platform/search/?q=mari").json()
    )


# --- phase 2: support tickets --------------------------------------------------------------


def test_a_ticket_goes_back_and_forth(company_x, company_y, make_client):
    owner = make_client(company_x, Role.OWNER)
    res = owner.post(
        "/api/v1/support/tickets/",
        {
            "subject": "Paiement non confirmé",
            "category": "payment",
            "priority": "high",
            "body": "J'ai payé par Wave hier, rien ne bouge.",
        },
        format="json",
    )
    assert res.status_code == 201, res.content
    ticket = res.json()
    assert ticket["reference"].startswith("TKT-") and len(ticket["messages"]) == 1

    other = make_client(company_y, Role.OWNER)
    assert other.get(f"/api/v1/support/tickets/{ticket['id']}/").status_code == 404
    assert other.get("/api/v1/support/tickets/").json()["count"] == 0

    support = _staff("support")
    support.post(
        f"/api/v1/platform/tickets/{ticket['id']}/reply/",
        {"body": "Note : vérifier chez Jèko", "internal": True},
        format="json",
    )
    reply = support.post(
        f"/api/v1/platform/tickets/{ticket['id']}/reply/",
        {"body": "Nous vérifions avec le prestataire."},
        format="json",
    )
    assert reply.json()["status"] == "in_progress"
    assert len(reply.json()["messages"]) == 3

    seen = owner.get(f"/api/v1/support/tickets/{ticket['id']}/").json()
    assert [m["body"] for m in seen["messages"]][-1] == "Nous vérifions avec le prestataire."
    assert all(not m["internal"] for m in seen["messages"])
    with tenant_context(company_x.id):
        assert Notification.objects.filter(kind="support").exists()

    me = support.user  # type: ignore[attr-defined]
    done = support.patch(
        f"/api/v1/platform/tickets/{ticket['id']}/",
        {"status": "resolved", "assigned_to": str(me.id)},
        format="json",
    )
    assert done.json()["status"] == "resolved" and done.json()["resolved_at"]
    assert support.get("/api/v1/platform/tickets/?status=active").json()["count"] == 0
    owner.post(
        f"/api/v1/support/tickets/{ticket['id']}/reply/",
        {"body": "Toujours bloqué."},
        format="json",
    )
    assert SupportTicket.objects.get(id=ticket["id"]).status == "open"


def test_agents_cannot_open_tickets(company_x, make_client):
    agent = make_client(company_x, Role.AGENT)
    assert agent.get("/api/v1/support/tickets/").status_code == 403


# --- phase 2: announcements ----------------------------------------------------------------


def test_an_announcement_reaches_the_administrators_and_shows_a_banner(company_x, make_client):
    owner = make_client(company_x, Role.OWNER)
    admin = _staff()
    created = admin.post(
        "/api/v1/platform/announcements/",
        {
            "title": "Maintenance samedi",
            "body": "Coupure de 5 minutes samedi à 23 h.",
            "level": "maintenance",
            "audience": "all",
            "banner": True,
        },
        format="json",
    )
    assert created.status_code == 201, created.content
    count = admin.get("/api/v1/platform/announcements/audience/?audience=all").json()
    assert count["companies"] >= 1
    sent = admin.post(f"/api/v1/platform/announcements/{created.json()['id']}/send/").json()
    assert sent["sent_at"] and sent["recipients"] >= 1
    again = admin.post(f"/api/v1/platform/announcements/{created.json()['id']}/send/")
    assert again.status_code == 409
    banners = owner.get("/api/v1/announcements/banners/").json()
    assert [b["title"] for b in banners] == ["Maintenance samedi"]
    with tenant_context(company_x.id):
        assert Notification.objects.filter(kind="announcement").exists()


# --- phase 2: technical, integrations, webhooks, payments ----------------------------------


def test_monitoring_counts_the_requests():
    tech = _staff("tech")
    tech.get("/api/v1/health/")
    body = tech.get("/api/v1/platform/monitoring/").json()
    assert body["requests"]["requests"] >= 1
    assert body["database"]["size_bytes"] > 0
    assert len(body["requests"]["series"]) == 60


def test_integrations_are_listed_and_tested_without_secrets():
    tech = _staff("tech")
    rows = tech.get("/api/v1/platform/integrations/").json()
    assert {r["key"] for r in rows} >= {"payments", "email", "storage", "push"}
    assert "JEKO_API_KEY" not in json.dumps(rows)
    res = tech.post("/api/v1/platform/integrations/storage/test/").json()
    assert res["ok"] is True


@override_settings(PAYMENT_PROVIDER="webhook", PAYMENT_WEBHOOK_SECRET="secret-de-test")
def test_every_webhook_call_is_kept(client):
    raw = json.dumps({"reference": "PQR-INCONNU", "status": "paid"}).encode()
    client.post(
        "/api/v1/billing/webhook/",
        raw,
        content_type="application/json",
        HTTP_X_POINTQR_SIGNATURE="0" * 64,
    )
    client.post(
        "/api/v1/billing/webhook/",
        raw,
        content_type="application/json",
        HTTP_X_POINTQR_SIGNATURE=providers.sign(raw),
    )
    outcomes = sorted(WebhookEvent.objects.values_list("outcome", flat=True))
    assert outcomes == ["rejected", "unknown"]
    rows = _staff("finance").get("/api/v1/platform/webhooks/").json()["results"]
    assert len(rows) == 2


def test_payment_statistics_by_method(make_client):
    owner = make_client(factories.CompanyFactory(subscription="gratuit"), Role.OWNER)
    owner.post("/api/v1/billing/payments/order/", {"kind": "extra_site"}, format="json")
    stats = _staff("finance").get("/api/v1/platform/payment-stats/").json()
    assert stats["attempts"] >= 1
    assert any(m["method"] == "transfer" for m in stats["by_method"])


# --- phase 3: promo codes and partners -----------------------------------------------------


def test_a_partner_code_discounts_and_earns_a_commission(make_client):
    admin = _staff()
    partner = admin.post(
        "/api/v1/platform/partners/",
        {"name": "Cabinet Konan", "commission_percent": "10.00"},
        format="json",
    ).json()
    code = admin.post(
        "/api/v1/platform/promo-codes/",
        {"code": "konan-20", "percent": 20, "partner": partner["id"], "max_uses": 5},
        format="json",
    )
    assert code.status_code == 201, code.content
    assert code.json()["code"] == "KONAN-20"

    owner = make_client(factories.CompanyFactory(subscription="gratuit"), Role.OWNER)
    body = {"kind": "subscription", "offer": "starter", "months": 1, "promo_code": "konan-20"}
    quote = owner.post("/api/v1/billing/quote/", body, format="json").json()
    assert quote["discount"] == round(quote["amount_ht"] * 20 / 100)
    bad = owner.post("/api/v1/billing/quote/", {**body, "promo_code": "FAUX"}, format="json")
    assert bad.status_code == 422 and bad.json()["code"] == "invalid_promo"

    order = owner.post("/api/v1/billing/payments/order/", body, format="json").json()
    finance = _staff("finance")
    finance.post(f"/api/v1/platform/payments/{order['payment']['id']}/confirm/", {}, format="json")
    assert PromoCode.objects.get(code="KONAN-20").uses == 1
    report = finance.get("/api/v1/platform/partners/report/").json()
    row = next(r for r in report if r["partner"] == "Cabinet Konan")
    assert row["payments"] == 1 and row["commission"] == round(row["amount_ht"] / 10)


def test_the_financial_report_is_an_excel_workbook(make_client):
    finance = _staff("finance")
    res = finance.get("/api/v1/platform/financial-report/", HTTP_ACCEPT="application/octet-stream")
    assert res.status_code == 200 and res.content[:2] == b"PK"
    assert _staff("support").get("/api/v1/platform/financial-report/").status_code == 403


def test_retention_figures():
    body = _staff("finance").get("/api/v1/platform/retention/").json()
    assert len(body["by_month"]) == 12 and "renewal_rate_pct" in body


# --- phase 3: settings, maintenance, public site -------------------------------------------


def test_maintenance_pauses_company_changes_but_not_check_ins(company_x, admin_x):
    admin = _staff()
    res = admin.patch(
        "/api/v1/platform/settings/",
        {"maintenance_mode": True, "maintenance_message": "Mise à jour en cours"},
        format="json",
    )
    assert res.status_code == 200
    blocked = admin_x.post("/api/v1/org-units/", {"name": "Achats"}, format="json")
    assert blocked.status_code == 503 and blocked.json()["detail"] == "Mise à jour en cours"
    assert admin_x.get("/api/v1/org-units/").status_code == 200
    status = APIClient().get("/api/v1/platform-status/").json()
    assert status["maintenance_mode"] is True
    admin.patch("/api/v1/platform/settings/", {"maintenance_mode": False}, format="json")
    assert admin_x.post("/api/v1/org-units/", {"name": "Achats"}, format="json").status_code == 201


def test_sign_up_can_be_closed():
    _staff().patch("/api/v1/platform/settings/", {"signup_open": False}, format="json")
    res = APIClient().post("/api/v1/signup/", {}, format="json")
    assert res.status_code == 403 and res.json()["code"] == "signup_closed"


def test_the_grace_period_follows_the_settings(company_x):
    from datetime import timedelta

    from django.utils import timezone

    from apps.tenancy import lifecycle

    sub = lifecycle.current_subscription(company_x)
    sub.end_date = timezone.localdate() - timedelta(days=5)
    sub.save()
    assert lifecycle.state(company_x).status == lifecycle.Status.GRACE
    _staff().patch("/api/v1/platform/settings/", {"grace_days": 3}, format="json")
    assert lifecycle.state(company_x).status == lifecycle.Status.READ_ONLY


def test_site_content_is_public_only_once_published():
    admin = _staff()
    faq = {"items": [{"q": "Combien ça coûte ?", "a": "Voir les offres."}]}
    saved = admin.put("/api/v1/platform/site-content/faq/draft/", {"draft": faq}, format="json")
    assert saved.json()["has_unpublished_changes"] is True
    assert APIClient().get("/api/v1/site-content/").json() == []
    admin.post("/api/v1/platform/site-content/faq/publish/")
    public = APIClient().get("/api/v1/site-content/").json()
    assert public == [{"key": "faq", "content": faq}]
    assert (
        admin.put(
            "/api/v1/platform/site-content/inconnu/draft/", {"draft": {}}, format="json"
        ).status_code
        == 404
    )


def test_payment_rows_hold_no_promo_by_default(make_client):
    owner = make_client(factories.CompanyFactory(subscription="gratuit"), Role.OWNER)
    owner.post("/api/v1/billing/payments/order/", {"kind": "extra_site"}, format="json")
    assert Payment.objects.filter(promo_code__isnull=False).count() == 0


def test_a_failed_payment_is_followed_by_a_reminder(make_client):
    company = factories.CompanyFactory(subscription="gratuit")
    owner = make_client(company, Role.OWNER)
    pid = owner.post(
        "/api/v1/billing/payments/order/", {"kind": "extra_site"}, format="json"
    ).json()["payment"]["id"]
    _staff("finance").post(f"/api/v1/platform/payments/{pid}/reject/")
    with tenant_context(company.id):
        assert Notification.objects.filter(title__contains="non abouti").exists()
