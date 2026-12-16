"""« Paramètres »: a person edits their own name and contact details."""

import pytest

from apps.accounts.models import Role, User
from apps.organization.models import Agent
from apps.tenancy.context import tenant_context
from conftest import client_for
from tests import factories

pytestmark = pytest.mark.django_db
URL = "/api/v1/auth/profile/"


def test_an_agent_edits_their_name_and_contact(company_x):
    agent = factories.AgentFactory(
        company=company_x, first_names="Makou", last_name="MANOUAN", employee_number="012"
    )
    user = factories.make_user(company_x, Role.AGENT, username="makou@gmail.com", agent=agent)
    client = client_for(user)
    body = client.get(URL).json()
    assert body["is_agent"] and body["initials"] == "MM" and body["employee_number"] == "012"

    res = client.patch(
        URL,
        {"first_names": "Makou Aya", "phone": "0701020304", "email": "aya@gmail.com"},
        format="json",
    )
    assert res.status_code == 200, res.content
    assert res.json()["phone"] == "0701020304"
    with tenant_context(company_x.id):
        agent = Agent.objects.get(id=agent.id)
        user = User.objects.get(id=user.id)
    assert agent.first_names == "Makou Aya" and agent.email == "aya@gmail.com"
    assert user.display_name == "Makou Aya MANOUAN" and user.email == "aya@gmail.com"
    assert user.username == "makou@gmail.com"  # the sign-in identifier does not change


def test_read_only_fields_are_ignored(company_x):
    agent = factories.AgentFactory(company=company_x, employee_number="012")
    user = factories.make_user(company_x, Role.AGENT, agent=agent)
    client_for(user).patch(URL, {"employee_number": "999", "username": "x"}, format="json")
    with tenant_context(company_x.id):
        assert Agent.objects.get(id=agent.id).employee_number == "012"


def test_a_name_cannot_be_emptied(company_x):
    agent = factories.AgentFactory(company=company_x)
    user = factories.make_user(company_x, Role.AGENT, agent=agent)
    assert client_for(user).patch(URL, {"last_name": " "}, format="json").status_code == 400


def test_an_administrator_edits_their_displayed_name(company_x):
    user = factories.make_user(company_x, Role.ADMIN, username="rh")
    res = client_for(user).patch(URL, {"display_name": "Service RH"}, format="json")
    assert res.status_code == 200 and res.json()["initials"] == "SR"
