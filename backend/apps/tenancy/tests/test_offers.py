"""Offer catalogue, limits, functions per offer, grace and read only (ADR-0017, R18, R19)."""

from datetime import date, timedelta

import pytest
from django.utils import timezone

from apps.accounts.models import Role
from apps.attendance.models import WorkDay
from apps.tenancy import lifecycle
from apps.tenancy.context import tenant_context
from apps.tenancy.models import Offer, SubscriptionEvent
from tests import factories

pytestmark = pytest.mark.django_db


def _company(code: str = "gratuit", **kwargs):
    company = factories.CompanyFactory(subscription=code)
    if kwargs:
        sub = lifecycle.current_subscription(company)
        for key, value in kwargs.items():
            setattr(sub, key, value)
        sub.save()
        lifecycle.forget(company)
    return company


def _agent_payload(n: int) -> dict:
    return {"employee_number": f"M{n:04d}", "last_name": "KONE", "first_names": f"Awa {n}"}


# --- catalogue -------------------------------------------------------------------------------


def test_the_catalogue_holds_the_grid_of_the_specification():
    offers = {o.code: o for o in Offer.objects.all()}
    assert len(offers) == 13
    assert offers["gratuit"].is_free and offers["gratuit"].max_agents == 5
    assert offers["starter"].monthly_price == 24900 and offers["starter"].max_admins == 1
    # One rule (2026-12-16): agents × 1,000 − 100 a month, 10 months a year, Éducation −30 %.
    for offer in offers.values():
        if offer.range == "general" and offer.monthly_price and offer.max_agents:
            assert offer.monthly_price == offer.max_agents * 1000 - 100, offer.code
            assert offer.annual_price == offer.monthly_price * 10, offer.code
    assert offers["business-plus"].annual_price == 2499000
    assert offers["business-education"].annual_price == 699900
    assert offers["enterprise-education"].annual_price == 3499900
    assert offers["sur-mesure"].on_quote and offers["sur-mesure"].max_agents is None
    assert "branding" in offers["business"].features
    assert "branding" not in offers["equipe"].features


def test_the_public_price_list_shows_published_active_offers(client):
    Offer.objects.filter(code="equipe").update(published=False)
    codes = [o["code"] for o in client.get("/api/v1/offers/").json()]
    assert "gratuit" in codes and "equipe" not in codes


def test_only_the_platform_edits_the_catalogue(admin_x, make_client):
    payload = {"code": "pilote", "name": "Pilote", "max_agents": 10, "max_sites": 1}
    assert admin_x.post("/api/v1/platform/offers/", payload, format="json").status_code == 403
    platform = make_client(None)
    res = platform.post("/api/v1/platform/offers/", payload, format="json")
    assert res.status_code == 201, res.content
    assert Offer.objects.get(code="pilote").max_agents == 10


# --- limits (RG-23, RG-24) -------------------------------------------------------------------


def test_the_free_offer_blocks_the_sixth_agent(make_client):
    company = _company("gratuit")
    owner = make_client(company, Role.OWNER)
    for n in range(5):
        assert owner.post("/api/v1/agents/", _agent_payload(n), format="json").status_code == 201
    res = owner.post("/api/v1/agents/", _agent_payload(9), format="json")
    assert res.status_code == 402
    body = res.json()
    assert body["code"] == "quota_exceeded" and "Starter" in body["detail"]
    assert "agents supplémentaires" in body["detail"]


def test_inactive_agents_do_not_count_and_reactivation_takes_a_slot(make_client):
    company = _company("gratuit")
    owner = make_client(company, Role.OWNER)
    for _ in range(5):
        factories.AgentFactory(company=company)
    gone = factories.AgentFactory(company=company, status="inactive")
    res = owner.patch(f"/api/v1/agents/{gone.id}/", {"status": "active"}, format="json")
    assert res.status_code == 402
    assert lifecycle.usage(company)["agents"] == 5


def test_warning_from_80_percent(make_client):
    company = _company("gratuit")
    for _ in range(4):
        factories.AgentFactory(company=company)
    owner = make_client(company, Role.OWNER)
    data = owner.get("/api/v1/subscription/").json()
    assert data["offer"]["code"] == "gratuit"
    assert data["warnings"] == [{"resource": "agents", "used": 4, "limit": 5, "blocked": False}]


def test_the_free_offer_has_one_site_and_no_secondary_administrator(make_client):
    company = _company("gratuit")
    owner = make_client(company, Role.OWNER)
    factories.SiteFactory(company=company)
    site = {"name": "Annexe", "latitude": "5.3", "longitude": "-4.0", "radius_m": 100}
    res = owner.post("/api/v1/sites/", site, format="json")
    assert res.status_code == 402 and res.json()["code"] == "quota_exceeded"
    user = {"username": "second", "display_name": "Second", "roles": ["admin"]}
    res = owner.post("/api/v1/users/", user, format="json")
    assert res.status_code == 402


def test_the_import_refuses_more_agents_than_the_offer_allows(make_client):
    company = _company("starter", max_agents=2)
    owner = make_client(company, Role.OWNER)
    from django.core.files.uploadedfile import SimpleUploadedFile

    csv = "matricule;nom;prénoms\nA1;KONE;Awa\nA2;YAO;Kofi\nA3;BAMBA;Ali\n".encode()
    upload = SimpleUploadedFile("agents.csv", csv, content_type="text/csv")
    res = owner.post("/api/v1/agents/import/", {"file": upload}, format="multipart")
    assert res.status_code == 400
    assert any(e["field"] == "offre" for e in res.json()["line_errors"])
    assert lifecycle.usage(company)["agents"] == 0


# --- functions per offer (§11.2) -------------------------------------------------------------


def test_the_free_offer_has_no_excel_import_nor_branding(make_client):
    company = _company("gratuit")
    owner = make_client(company, Role.OWNER)
    from django.core.files.uploadedfile import SimpleUploadedFile

    upload = SimpleUploadedFile("a.csv", b"matricule;nom;prenoms\n", content_type="text/csv")
    res = owner.post("/api/v1/agents/import/", {"file": upload}, format="multipart")
    assert res.status_code == 402 and res.json()["code"] == "feature_unavailable"
    res = owner.patch("/api/v1/settings/company/", {"primary_color": "#112233"}, format="json")
    assert res.status_code == 402 and "Business" in res.json()["detail"]


def test_reports_simple_export_is_free_full_reports_are_not(make_client):
    company = _company("gratuit")
    owner = make_client(company, Role.OWNER)
    period = {"start": "2026-11-01", "end": "2026-11-30"}
    simple = owner.post("/api/v1/reports/", {"kind": "checkins", **period}, format="json")
    assert simple.status_code == 201, simple.content
    full = owner.post("/api/v1/reports/", {"kind": "punctuality", **period}, format="json")
    assert full.status_code == 402


def test_history_is_limited_to_three_months_on_the_free_offer(make_client):
    company = _company("gratuit")
    agent = factories.AgentFactory(company=company)
    old = timezone.localdate() - timedelta(days=200)
    recent = timezone.localdate() - timedelta(days=10)
    with tenant_context(company.id):
        for day in (old, recent):
            WorkDay.objects.create(agent=agent, date=day, status="present")
    owner = make_client(company, Role.OWNER)
    dates = [d["date"] for d in owner.get("/api/v1/workdays/").json()["results"]]
    assert recent.isoformat() in dates and old.isoformat() not in dates


# --- lifecycle (RG-25, RG-29) ----------------------------------------------------------------


def test_grace_then_read_only():
    end = date(2026, 6, 30)
    company = _company("starter", end_date=end)
    assert lifecycle.state(company, end).status == lifecycle.Status.ACTIVE
    assert lifecycle.state(company, end + timedelta(days=15)).status == lifecycle.Status.GRACE
    late = lifecycle.state(company, end + timedelta(days=16))
    assert late.status == lifecycle.Status.READ_ONLY and late.read_only


def test_the_trial_ends_on_the_free_offer():
    company = factories.CompanyFactory()
    lifecycle.assign_offer(
        company, Offer.objects.get(code="business"), start_date=date(2026, 1, 1), trial_days=14
    )
    assert lifecycle.state(company, date(2026, 1, 10)).status == lifecycle.Status.TRIAL
    after = lifecycle.state(company, date(2026, 1, 20))
    assert after.offer.code == "gratuit" and not after.has("branding")


def test_read_only_refuses_writes_but_keeps_reading(make_client):
    company = _company("starter", end_date=timezone.localdate() - timedelta(days=30))
    owner = make_client(company, Role.OWNER)
    assert owner.get("/api/v1/agents/").status_code == 200
    res = owner.post("/api/v1/agents/", _agent_payload(1), format="json")
    assert res.status_code == 402 and res.json()["code"] == "read_only"
    assert owner.get("/api/v1/subscription/").json()["status"] == "read_only"


def test_nothing_is_deleted_in_read_only():
    company = _company("starter", end_date=date(2025, 1, 31))
    factories.AgentFactory(company=company)
    assert lifecycle.state(company).read_only
    assert lifecycle.usage(company)["agents"] == 1


# --- change of offer and history (EF-60, RG-27) ----------------------------------------------


def test_a_downgrade_is_refused_while_usage_exceeds_the_new_offer(make_client):
    company = _company("business")
    for _ in range(6):
        factories.AgentFactory(company=company)
    platform = make_client(None)
    url = f"/api/v1/platform/companies/{company.id}/change-offer/"
    res = platform.post(url, {"offer": "gratuit"}, format="json")
    assert res.status_code == 409 and res.json()["code"] == "usage_exceeds_offer"
    res = platform.post(url, {"offer": "starter", "end_date": "2027-12-31"}, format="json")
    assert res.status_code == 201, res.content
    assert lifecycle.state(company).offer.code == "starter"


def test_every_change_is_in_the_history(make_client):
    company = _company("starter")
    lifecycle.assign_offer(company, Offer.objects.get(code="business"), end_date=date(2027, 12, 31))
    kinds = list(SubscriptionEvent.objects.filter(company=company).values_list("kind", flat=True))
    assert kinds == ["offer_changed", "offer_assigned"]
    owner = make_client(company, Role.OWNER)
    admin = make_client(company, Role.ADMIN)
    history = owner.get("/api/v1/subscription/history/").json()
    assert history[0]["after"]["offer"] == "business"
    assert admin.get("/api/v1/subscription/history/").status_code == 403


def test_platform_statistics_by_offer(make_client):
    _company("gratuit")
    _company("starter", end_date=date(2025, 1, 31))
    stats = make_client(None).get("/api/v1/platform/stats/").json()
    offers = {row["key"]: row["companies"] for row in stats["by_offer"]}
    states = {row["key"]: row["companies"] for row in stats["by_status"]}
    assert offers["gratuit"] >= 1 and states["read_only"] >= 1


# --- daily watch (RG-24, RG-25, RG-29) -------------------------------------------------------


def test_the_daily_watch_records_each_change_once_and_warns_the_administrators():
    from apps.notifications.models import Notification
    from apps.tenancy.tasks import watch

    company = _company("starter", end_date=timezone.localdate() - timedelta(days=3))
    owner = factories.make_user(company, Role.OWNER)
    with tenant_context(company.id):
        assert watch(company) == 1  # active → grace
        assert watch(company) == 0  # recorded once
        titles = list(Notification.objects.filter(user=owner).values_list("title", flat=True))
    assert titles == ["Abonnement échu : période de grâce"]
    events = SubscriptionEvent.objects.filter(company=company, kind="status_changed")
    assert [e.after["status"] for e in events] == ["grace"]


def test_the_daily_watch_warns_at_80_percent_once():
    from apps.notifications.models import Notification
    from apps.tenancy.tasks import watch

    company = _company("gratuit")
    owner = factories.make_user(company, Role.OWNER)
    for _ in range(4):
        factories.AgentFactory(company=company)
    with tenant_context(company.id):
        watch(company)
        watch(company)
        titles = list(Notification.objects.filter(user=owner).values_list("title", flat=True))
    assert titles == ["Limite de l'offre à 80 % : 4/5 agents actifs"]


# --- archiving of inactive free spaces (RG-30) --------------------------------------------


def test_an_inactive_free_space_is_warned_then_archived_and_stays_readable(make_client):
    from apps.tenancy.archiving import check
    from apps.tenancy.models import Company

    company = _company("gratuit")
    Company.objects.filter(id=company.id).update(created_at=timezone.now() - timedelta(days=200))
    company.refresh_from_db()
    owner = make_client(company, Role.OWNER)
    with tenant_context(company.id):
        assert check(company) == "warned"
        assert check(company) is None  # the notice period runs
    SubscriptionEvent.objects.filter(company=company, kind="archive_warning").update(
        created_at=timezone.now() - timedelta(days=31)
    )
    with tenant_context(company.id):
        assert check(company) == "archived"
    company.refresh_from_db()
    assert company.status == Company.Status.ARCHIVED
    assert owner.get("/api/v1/agents/").status_code == 200  # data still readable
    res = owner.post(
        "/api/v1/sites/", {"name": "X", "latitude": "5", "longitude": "-4"}, format="json"
    )
    assert res.status_code == 402 and res.json()["code"] == "read_only"


def test_a_paid_space_is_never_archived():
    from apps.tenancy.archiving import check
    from apps.tenancy.models import Company

    company = _company("starter")
    Company.objects.filter(id=company.id).update(created_at=timezone.now() - timedelta(days=400))
    company.refresh_from_db()
    with tenant_context(company.id):
        assert check(company) is None
