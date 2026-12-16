import pytest
from rest_framework.test import APIClient

from apps.accounts.models import Role
from apps.kiosks.models import Kiosk
from apps.tenancy.context import tenant_context
from tests import factories

pytestmark = pytest.mark.django_db


def _pair(company, admin_client, site):
    res = admin_client.post(
        "/api/v1/kiosks/pairing-codes/", {"site": str(site.id), "name": "Hall"}, format="json"
    )
    assert res.status_code == 201, res.content
    code = res.json()["code"]
    assert len(code) == 6 and code.isdigit()
    return APIClient(HTTP_X_COMPANY_CODE=company.code).post(
        "/api/v1/kiosk/pair/", {"code": code}, format="json"
    )


def test_pairing_returns_identity_key_and_token_once(company_x, admin_x):
    site = factories.SiteFactory(company=company_x)
    res = _pair(company_x, admin_x, site)
    assert res.status_code == 201, res.content
    body = res.json()
    assert body["site"]["id"] == str(site.id)
    assert len(body["secret"]) == 43  # 32 bytes, base64url without padding
    with tenant_context(company_x.id):
        kiosk = Kiosk.objects.get(id=body["kiosk_id"])
        assert body["secret"] not in kiosk.secret_key  # encrypted at rest (ENF-08)
    code_reuse = APIClient(HTTP_X_COMPANY_CODE="MINX").post(
        "/api/v1/kiosk/pair/", {"code": "000000"}, format="json"
    )
    assert code_reuse.status_code == 400


def test_wrong_pairing_codes_are_capped_per_company(company_x, admin_x):
    """Many machines together cannot try the million 6-digit codes of one company."""
    from django.core.cache import cache

    from apps.kiosks.views import PAIRING_FAILURES_MAX

    tablet = APIClient(HTTP_X_COMPANY_CODE=company_x.code)
    assert tablet.post("/api/v1/kiosk/pair/", {"code": "000000"}, format="json").status_code == 400
    key = f"pq:pair-failures:{company_x.id}"
    assert cache.get(key) == 1
    cache.set(key, PAIRING_FAILURES_MAX, 900)
    site = factories.SiteFactory(company=company_x)
    res = _pair(company_x, admin_x, site)  # even the right code waits
    assert res.status_code == 429 and res.json()["code"] == "pairing_locked"


def test_heartbeat_resyncs_clock_and_delivers_rotated_key(company_x, admin_x):
    site = factories.SiteFactory(company=company_x)
    body = _pair(company_x, admin_x, site).json()
    machine = APIClient(HTTP_AUTHORIZATION=f"Kiosk {body['token']}", HTTP_X_COMPANY_CODE="MINX")
    beat = machine.post(
        "/api/v1/kiosk/heartbeat/", {"key_version": 1, "pending": 3}, format="json"
    ).json()
    assert "secret" not in beat and beat["epoch_ms"] > 0
    admin_x.post(f"/api/v1/kiosks/{body['kiosk_id']}/rotate-key/")
    beat = machine.post(
        "/api/v1/kiosk/heartbeat/", {"key_version": 1, "pending": 3}, format="json"
    ).json()
    assert beat["key_version"] == 2 and beat["secret"] != body["secret"]
    listed = admin_x.get("/api/v1/kiosks/").json()["results"][0]
    assert listed["online"] is True and listed["pending_offline"] == 3


def test_bad_machine_token_is_rejected(company_x, admin_x):
    site = factories.SiteFactory(company=company_x)
    body = _pair(company_x, admin_x, site).json()
    forged = APIClient(
        HTTP_AUTHORIZATION=f"Kiosk {body['kiosk_id']}.forged", HTTP_X_COMPANY_CODE="MINX"
    )
    assert forged.post("/api/v1/kiosk/heartbeat/", {}, format="json").status_code == 401


def test_kiosk_of_company_x_is_unknown_in_company_y(company_x, company_y, admin_x):
    site = factories.SiteFactory(company=company_x)
    body = _pair(company_x, admin_x, site).json()
    wrong_tenant = APIClient(
        HTTP_AUTHORIZATION=f"Kiosk {body['token']}", HTTP_X_COMPANY_CODE="PMEY"
    )
    assert wrong_tenant.post("/api/v1/kiosk/heartbeat/", {}, format="json").status_code == 401


def test_kiosks_are_unlimited_even_on_the_free_offer(make_client):
    """§11.1: any screen can be a kiosk, in every offer."""
    company = factories.CompanyFactory(subscription="gratuit")
    owner = make_client(company, Role.OWNER)
    site = factories.SiteFactory(company=company)
    for _ in range(3):
        assert _pair(company, owner, site).status_code == 201


def test_a_kiosk_without_check_ins_is_deleted(company_x, admin_x):
    site = factories.SiteFactory(company=company_x)
    body = _pair(company_x, admin_x, site).json()
    assert admin_x.delete(f"/api/v1/kiosks/{body['kiosk_id']}/").status_code == 204
    with tenant_context(company_x.id):
        assert not Kiosk.objects.filter(id=body["kiosk_id"]).exists()
    machine = APIClient(HTTP_AUTHORIZATION=f"Kiosk {body['token']}", HTTP_X_COMPANY_CODE="MINX")
    assert machine.post("/api/v1/kiosk/heartbeat/", {}, format="json").status_code == 401


def test_a_kiosk_with_check_ins_is_revoked_and_hidden(company_x, admin_x):
    from django.utils import timezone

    from apps.attendance.models import CheckIn

    site = factories.SiteFactory(company=company_x)
    body = _pair(company_x, admin_x, site).json()
    agent = factories.AgentFactory(company=company_x)
    with tenant_context(company_x.id):
        now = timezone.now()
        CheckIn.objects.create(
            company=company_x,
            agent=agent,
            site=site,
            kiosk_id=body["kiosk_id"],
            direction="in",
            mode="A",
            trust="high",
            server_ts=now,
            effective_ts=now,
            result="accepted",
        )
    assert admin_x.delete(f"/api/v1/kiosks/{body['kiosk_id']}/").status_code == 204
    assert admin_x.get("/api/v1/kiosks/").json()["count"] == 0
    with tenant_context(company_x.id):
        kiosk = Kiosk.objects.get(id=body["kiosk_id"])
    assert kiosk.status == "revoked" and kiosk.deleted_at is not None


def test_an_agent_cannot_delete_a_kiosk(company_x, admin_x, make_client):
    site = factories.SiteFactory(company=company_x)
    body = _pair(company_x, admin_x, site).json()
    agent = make_client(company_x, Role.AGENT)
    assert agent.delete(f"/api/v1/kiosks/{body['kiosk_id']}/").status_code == 403
