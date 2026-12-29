"""The same rule for everyone: whoever has no schedule of their own follows the company's."""

from datetime import time

import pytest
import time_machine
from rest_framework.test import APIClient

from apps.accounts.models import Role
from apps.accounts.self_checkin import enable_self_checkin
from apps.accounts.tokens import issue_tokens
from apps.attendance import tasks
from apps.attendance.models import WorkDay
from apps.attendance.tests.conftest import at, scene  # noqa: F401 - shared fixture
from apps.organization.models import Agent
from apps.organization.services import bind_device
from apps.schedules.selectors import schedule_for, schedules_for
from apps.tenancy.context import tenant_context
from tests import factories

pytestmark = pytest.mark.django_db

DAY = at(8, 0).date()


@pytest.fixture
def owner(scene):
    """The company's owner, with « Mon pointage » enabled long ago and their own phone."""
    user = factories.make_user(scene.company, Role.OWNER, username="patron")
    with tenant_context(scene.company.id):
        enable_self_checkin(user, scene.company)
        Agent.objects.filter(pk=user.agent_id).update(created_at=at(8, 0, day=1))
        bind_device(user.agent, "phone-patron")
    return user


def _scan(scene, owner, moment):
    access = issue_tokens(owner, mfa=True).access
    client = APIClient(HTTP_AUTHORIZATION=f"Bearer {access}")
    return scene.scan(moment, device="phone-patron", client=client)


def test_an_administrator_is_late_like_anyone_else(scene, owner):
    with time_machine.travel(at(7, 52), tick=False):
        res = _scan(scene, owner, at(7, 52)).json()
    assert res["result"] == "accepted", res
    with tenant_context(scene.company.id):
        day = WorkDay.objects.get(agent=owner.agent, date=DAY)
        assert (day.status, day.late_minutes) == ("late", 22)


def test_an_administrator_within_the_tolerance_is_on_time(scene, owner):
    with time_machine.travel(at(7, 39), tick=False):
        _scan(scene, owner, at(7, 39))
    with tenant_context(scene.company.id):
        day = WorkDay.objects.get(agent=owner.agent, date=DAY)
        assert (day.status, day.late_minutes) == ("present", 0)


def test_an_administrator_who_does_not_check_in_is_absent(scene, owner):
    with time_machine.travel(at(23, 35), tick=False):
        tasks.close_day()
    with tenant_context(scene.company.id):
        assert WorkDay.objects.get(agent=owner.agent, date=DAY).status == "absent"


def test_the_most_followed_schedule_applies_and_an_own_one_wins(company_x):
    night = factories.ScheduleFactory(company=company_x, start_time=time(20), end_time=time(6))
    office = factories.ScheduleFactory(company=company_x)
    for _ in range(2):
        factories.AgentFactory(company=company_x, schedule=office)
    guard = factories.AgentFactory(company=company_x, schedule=night)
    nobody = factories.AgentFactory(company=company_x)
    with tenant_context(company_x.id):
        assert schedule_for(nobody, DAY) == office
        assert schedule_for(guard, DAY) == night
        assert schedules_for([nobody, guard], DAY) == {nobody.id: office, guard.id: night}


def test_a_company_without_schedule_or_another_company_s_changes_nothing(company_x, company_y):
    factories.ScheduleFactory(company=company_y)
    agent = factories.AgentFactory(company=company_x)
    with tenant_context(company_x.id):
        assert schedule_for(agent, DAY) is None
        assert schedules_for([agent], DAY) == {agent.id: None}
