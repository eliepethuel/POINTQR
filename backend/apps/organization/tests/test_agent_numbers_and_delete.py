"""Automatic employee numbers (001, 002…) and deletion of an agent by an administrator."""

import pytest
from django.core.cache import cache
from django.utils import timezone
from rest_framework.test import APIClient

from apps.accounts.models import Role, User
from apps.attendance.models import CheckIn
from apps.audit.models import AuditLog
from apps.organization.models import Agent
from apps.tenancy.context import tenant_context
from tests import factories
from tests.factories import AgentFactory, SiteFactory

pytestmark = pytest.mark.django_db
AGENTS = "/api/v1/agents/"


def _new(client, **extra) -> dict:
    res = client.post(AGENTS, {"last_name": "KONE", "first_names": "Awa", **extra}, format="json")
    assert res.status_code == 201, res.content
    return res.json()


# --- automatic numbers -------------------------------------------------------------------


def test_an_agent_without_number_gets_the_next_one(admin_x):
    assert _new(admin_x)["employee_number"] == "001"
    assert _new(admin_x)["employee_number"] == "002"
    assert _new(admin_x, employee_number="MAT-9")["employee_number"] == "MAT-9"
    assert _new(admin_x)["employee_number"] == "003"  # « MAT-9 » is not numeric


def test_the_numbering_follows_the_existing_width(admin_x, company_x):
    AgentFactory(company=company_x, employee_number="0041")
    assert _new(admin_x)["employee_number"] == "0042"


def test_each_company_has_its_own_numbering(admin_x, company_y):
    AgentFactory(company=company_y, employee_number="007")
    assert _new(admin_x)["employee_number"] == "001"


def test_the_number_cannot_be_emptied_later(admin_x):
    agent = _new(admin_x)
    res = admin_x.patch(f"{AGENTS}{agent['id']}/", {"employee_number": " "}, format="json")
    assert res.status_code == 400


def test_a_member_who_joins_with_the_link_gets_a_number(admin_x, company_x):
    cache.clear()
    code = admin_x.post("/api/v1/join-codes/", {"days": 7}, format="json").json()["code"]
    res = APIClient().post(
        "/api/v1/auth/join/",
        {
            "company_code": company_x.code,
            "code": code,
            "last_name": "Koné",
            "first_names": "Awa",
            "email": "awa@gmail.com",
            "password": "Rejoindre-2026-solide",
        },
        format="json",
    )
    assert res.status_code in (200, 201), res.content
    with tenant_context(company_x.id):
        agent = Agent.objects.get(email="awa@gmail.com")
    assert agent.employee_number == "001"
    # Validation without typing a number keeps it.
    ok = admin_x.post(f"{AGENTS}{agent.id}/approve-join/", {}, format="json")
    assert ok.status_code == 200, ok.content
    assert ok.json()["employee_number"] == "001"
    assert ok.json()["status"] == "active"


# --- permanent deletion ------------------------------------------------------------------


def _delete(client, agent):
    return client.post(f"{AGENTS}{agent.id}/delete/")


def test_the_main_administrator_deletes_an_agent_who_never_checked_in(admin_x, company_x):
    agent = AgentFactory(company=company_x)
    account = factories.make_user(company_x, Role.AGENT, username="awa", agent=agent)
    assert _delete(admin_x, agent).status_code == 204
    with tenant_context(company_x.id):
        assert not Agent.objects.filter(id=agent.id).exists()
        assert not User.objects.filter(id=account.id, is_active=True).exists()
        assert AuditLog.objects.filter(action="agent.deleted", object_id=str(agent.id)).exists()


def test_a_secondary_administrator_deletes_too(hr_x, company_x):
    agent = AgentFactory(company=company_x)
    assert _delete(hr_x, agent).status_code == 204


def test_an_agent_cannot_delete(company_x, make_client):
    agent = AgentFactory(company=company_x)
    assert _delete(make_client(company_x, Role.AGENT), agent).status_code == 403


def test_an_agent_with_check_ins_disappears_but_their_history_is_kept(admin_x, company_x):
    agent = AgentFactory(company=company_x, employee_number="007", email="awa@gmail.com")
    account = factories.make_user(company_x, Role.AGENT, username="awa@gmail.com", agent=agent)
    site = SiteFactory(company=company_x)
    with tenant_context(company_x.id):
        now = timezone.now()
        CheckIn.objects.create(
            company=company_x,
            agent=agent,
            site=site,
            direction="in",
            mode="C",
            trust="medium",
            server_ts=now,
            effective_ts=now,
            result="accepted",
        )
    assert _delete(admin_x, agent).status_code == 204
    with tenant_context(company_x.id):
        archived = Agent.objects.get(id=agent.id)
        assert archived.status == Agent.Status.DELETED
        assert archived.employee_number.startswith("007~") and archived.email == ""
        assert CheckIn.objects.filter(agent=agent).count() == 1  # the legal record stays
        assert not User.objects.get(id=account.id).is_active
    # Gone from every screen: agents, accounts, check-ins, days.
    assert admin_x.get(AGENTS).json()["count"] == 0
    assert admin_x.get(f"{AGENTS}{agent.id}/").status_code == 404
    users = admin_x.get("/api/v1/users/").json()["results"]
    assert all("supprime" not in u["username"] for u in users)
    assert admin_x.get("/api/v1/checkins/").json()["results"] == []
    # Number and e-mail are free again.
    assert _new(admin_x, employee_number="007")["employee_number"] == "007"


def test_an_agent_who_is_also_administrator_is_kept(admin_x, company_x):
    agent = AgentFactory(company=company_x)
    factories.make_user(company_x, Role.ADMIN, Role.AGENT, username="chef", agent=agent)
    assert _delete(admin_x, agent).json()["code"] == "agent_is_admin"


def test_another_company_agent_is_not_found(admin_x, company_y):
    agent = AgentFactory(company=company_y)
    assert _delete(admin_x, agent).status_code == 404


def test_a_deleted_agent_can_join_again_with_the_same_e_mail(admin_x, company_x):
    from apps.audit.services import record

    agent = AgentFactory(company=company_x, employee_number="001", email="awa@gmail.com")
    account = factories.make_user(company_x, Role.AGENT, username="awa@gmail.com", agent=agent)
    with tenant_context(company_x.id):
        record("auth.login", account, actor=account)  # the audit trail keeps the account
    assert _delete(admin_x, agent).status_code == 204
    with tenant_context(company_x.id):
        kept = User.objects.get(id=account.id)
    assert not kept.is_active and kept.username.startswith("awa@gmail.com~supprime-")
    assert kept.email == ""

    cache.clear()
    code = admin_x.post("/api/v1/join-codes/", {"days": 7}, format="json").json()["code"]
    res = APIClient().post(
        "/api/v1/auth/join/",
        {
            "company_code": company_x.code,
            "code": code,
            "last_name": "Koné",
            "first_names": "Awa",
            "email": "awa@gmail.com",
            "password": "Rejoindre-2026-solide",
        },
        format="json",
    )
    assert res.status_code in (200, 201), res.content
    with tenant_context(company_x.id):
        assert Agent.objects.get(email="awa@gmail.com").employee_number == "001"
