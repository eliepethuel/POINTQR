"""Joining with a collective QR or code (EF-52, EF-53, RG-18, RG-19, ADR-0019)."""

import re
from datetime import timedelta

import pytest
from django.core import mail
from django.core.cache import cache
from django.utils import timezone
from rest_framework.test import APIClient

from apps.accounts.models import JoinCode, Role, User
from apps.notifications.models import Notification
from apps.organization.models import Agent
from apps.tenancy.context import tenant_context
from tests import factories

pytestmark = pytest.mark.django_db

PERSON = {
    "last_name": "Koné",
    "first_names": "Awa",
    "email": "awa@gmail.com",
    "password": "Rejoindre-2026-solide",
}


@pytest.fixture
def anon():
    cache.clear()  # the join throttle is per IP
    return APIClient()


def _code(admin, **extra):
    res = admin.post("/api/v1/join-codes/", {"label": "Rentrée", "days": 7, **extra}, format="json")
    assert res.status_code == 201, res.content
    return res.json()


def _join(anon, company, code, capture=None, **changes):
    body = {"company_code": company.code, "code": code, **PERSON, **changes}
    if capture is None:
        return anon.post("/api/v1/auth/join/", body, format="json")
    with capture(execute=True):
        return anon.post("/api/v1/auth/join/", body, format="json")


def test_an_administrator_creates_a_code_with_a_link(admin_x, company_x):
    data = _code(admin_x, max_uses=30)
    assert len(data["code"]) == 8 and data["state"] == "active"
    assert data["link"].endswith(f"/rejoindre/{company_x.code}/{data['code']}")


def test_an_agent_cannot_create_codes(make_client, company_x):
    agent = make_client(company_x, Role.AGENT)
    assert agent.post("/api/v1/join-codes/", {"days": 7}, format="json").status_code == 403


def test_the_company_code_alone_gives_no_right(anon, company_x):
    res = _join(anon, company_x, "NOPE1234")
    assert res.status_code == 422 and res.json()["code"] == "join_code_invalid"


def test_joining_creates_a_pending_agent_who_cannot_check_in(
    anon, admin_x, company_x, django_capture_on_commit_callbacks
):
    code = _code(admin_x)["code"]
    info = anon.get(f"/api/v1/auth/join/?entreprise={company_x.code}&code={code}").json()
    assert info["company"] == company_x.legal_name
    res = _join(anon, company_x, code, django_capture_on_commit_callbacks)
    assert res.status_code == 201 and res.json()["state"] == "pending"
    with tenant_context(company_x.id):
        agent = Agent.objects.get(email="awa@gmail.com")
        assert agent.status == Agent.Status.PENDING and agent.last_name == "KONÉ"
        user = User.objects.get(agent=agent)
        assert user.roles == [Role.AGENT]
        assert Notification.objects.filter(kind="join").exists()  # administrators are told
        assert JoinCode.objects.get(code=code).uses == 1


def test_an_administrator_validates_with_number_site_and_schedule(
    anon, admin_x, company_x, django_capture_on_commit_callbacks
):
    code = _code(admin_x)["code"]
    _join(anon, company_x, code)
    site = factories.SiteFactory(company=company_x)
    schedule = factories.ScheduleFactory(company=company_x)
    with tenant_context(company_x.id):
        agent = Agent.objects.get(email="awa@gmail.com")
    pending = admin_x.get("/api/v1/agents/?status=pending").json()["results"]
    assert [a["id"] for a in pending] == [str(agent.id)]
    with django_capture_on_commit_callbacks(execute=True):
        res = admin_x.post(
            f"/api/v1/agents/{agent.id}/approve-join/",
            {"employee_number": "M0042", "site": str(site.id), "schedule": str(schedule.id)},
            format="json",
        )
    assert res.status_code == 200, res.content
    assert res.json()["status"] == "active" and res.json()["employee_number"] == "M0042"
    assert "validé" in mail.outbox[-1].subject


def test_a_refused_member_loses_access(anon, admin_x, company_x):
    code = _code(admin_x)["code"]
    _join(anon, company_x, code)
    with tenant_context(company_x.id):
        agent = Agent.objects.get(email="awa@gmail.com")
    assert admin_x.post(f"/api/v1/agents/{agent.id}/reject-join/").status_code == 200
    with tenant_context(company_x.id):
        assert not User.objects.get(agent=agent).is_active
        assert Agent.objects.get(id=agent.id).status == Agent.Status.INACTIVE


def test_expired_exhausted_and_revoked_codes_create_nothing(anon, admin_x, company_x):
    one = _code(admin_x, max_uses=1)["code"]
    assert _join(anon, company_x, one).status_code == 201
    second = _join(anon, company_x, one, email="autre@gmail.com")
    assert second.status_code == 422  # exhausted

    revoked = _code(admin_x)
    assert admin_x.post(f"/api/v1/join-codes/{revoked['id']}/revoke/").json()["state"] == "revoked"
    assert _join(anon, company_x, revoked["code"], email="x@gmail.com").status_code == 422

    old = _code(admin_x)
    with tenant_context(company_x.id):
        JoinCode.objects.filter(id=old["id"]).update(expires_at=timezone.now() - timedelta(1))
    assert _join(anon, company_x, old["code"], email="y@gmail.com").status_code == 422


def test_an_address_of_the_trusted_domain_is_validated_after_confirmation(
    anon, admin_x, company_x, django_capture_on_commit_callbacks
):
    code = _code(admin_x, email_domain="@Palmiers.ci")["code"]
    res = _join(anon, company_x, code, django_capture_on_commit_callbacks, email="awa@palmiers.ci")
    assert res.json()["state"] == "confirm_email"
    token = re.search(r"/rejoindre/confirmer/(\w+)", mail.outbox[-1].body).group(1)
    done = anon.post("/api/v1/auth/join/confirm/", {"token": token}, format="json")
    assert done.status_code == 200 and done.json()["status"] == "active"


def test_an_existing_member_cannot_join_twice(anon, admin_x, company_x):
    code = _code(admin_x)["code"]
    _join(anon, company_x, code)
    again = _join(anon, company_x, code)
    assert again.status_code == 409 and again.json()["code"] == "already_member"


def test_links_sent_before_the_short_ones_still_work():
    from django.core import signing

    from apps.accounts import joining

    token = signing.dumps({"c": "company", "a": "agent"}, salt=joining.CONFIRM_SALT)
    assert joining._signed_link(token) == {"c": "company", "a": "agent"}


def test_a_link_of_a_service_places_the_person_there(
    anon, admin_x, company_x, django_capture_on_commit_callbacks
):
    unit = factories.OrgUnitFactory(company=company_x, name="Comptabilité")
    other = factories.OrgUnitFactory(company=company_x, name="Technique")
    _code(admin_x)  # a general link, left out of the list of the service
    code = _code(admin_x, org_unit=str(unit.id))
    assert code["org_unit_name"] == "Comptabilité"
    listed = admin_x.get(f"/api/v1/join-codes/?org_unit={unit.id}").json()["results"]
    assert [c["id"] for c in listed] == [code["id"]]

    shown = {"org_unit": "Comptabilité", "org_unit_kind": "service"}
    info = anon.get(f"/api/v1/auth/join/?entreprise={company_x.code}&code={code['code']}").json()
    assert shown.items() <= info.items()
    res = _join(  # the service comes from the link, never from the person
        anon, company_x, code["code"], django_capture_on_commit_callbacks, org_unit=str(other.id)
    )
    assert res.status_code == 201 and shown.items() <= res.json().items()

    pending = admin_x.get("/api/v1/agents/?status=pending").json()["results"][0]
    assert pending["org_unit_name"] == "Comptabilité"
    with tenant_context(company_x.id):
        assert "Service : Comptabilité" in Notification.objects.filter(kind="join")[0].body
    tree = {n["name"]: n["agent_count"] for n in admin_x.get("/api/v1/org-units/tree/").json()}
    assert tree["Comptabilité"] == 0  # counted once validated

    url = f"/api/v1/agents/{pending['id']}/approve-join/"
    assert admin_x.post(url, {}, format="json").json()["org_unit"] == str(unit.id)


def test_the_administrator_can_change_or_clear_the_service(anon, admin_x, company_x):
    unit = factories.OrgUnitFactory(company=company_x)
    _join(anon, company_x, _code(admin_x, org_unit=str(unit.id))["code"])
    pending = admin_x.get("/api/v1/agents/?status=pending").json()["results"][0]
    url = f"/api/v1/agents/{pending['id']}/approve-join/"
    assert admin_x.post(url, {"org_unit": None}, format="json").json()["org_unit"] is None


def test_a_link_cannot_point_to_the_service_of_another_company(admin_x, company_y):
    foreign = factories.OrgUnitFactory(company=company_y)
    res = admin_x.post("/api/v1/join-codes/", {"org_unit": str(foreign.id)}, format="json")
    assert res.status_code == 400


def test_the_link_disappears_with_its_service(anon, admin_x, company_x):
    unit = factories.OrgUnitFactory(company=company_x)
    code = _code(admin_x, org_unit=str(unit.id))["code"]
    with tenant_context(company_x.id):
        unit.delete()
    assert _join(anon, company_x, code).status_code == 422


def test_the_units_of_the_chart_are_sorted_by_name(admin_x, company_x):
    for name in ("Technique", "Accueil", "Comptabilité"):
        factories.OrgUnitFactory(company=company_x, name=name)
    names = [n["name"] for n in admin_x.get("/api/v1/org-units/tree/").json()]
    assert names == ["Accueil", "Comptabilité", "Technique"]
