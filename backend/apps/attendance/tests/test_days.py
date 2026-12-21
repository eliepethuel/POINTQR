"""R6, work days, periods (RG-14), dashboard, WebSocket and scheduled jobs."""

from datetime import date, time, timedelta

import pytest
import time_machine
from channels.testing import WebsocketCommunicator

from apps.accounts.models import Role
from apps.accounts.tokens import issue_tokens
from apps.attendance import corrections, tasks
from apps.attendance.models import CheckIn, WorkDay
from apps.notifications.models import Notification
from apps.requests_app.models import Request
from apps.schedules.models import ScheduleAssignment
from apps.tenancy.context import tenant_context
from config.asgi import application
from tests import factories

from .conftest import at

pytestmark = pytest.mark.django_db


def test_R6_forgotten_exit_marks_the_day_incomplete_and_notifies(scene):
    with time_machine.travel(at(7, 31), tick=False):
        assert scene.scan(at(7, 31)).json()["result"] == "accepted"
    with time_machine.travel(at(0, 25, day=17), tick=False):
        tasks.missing_exits()
    with tenant_context(scene.company.id):
        day = WorkDay.objects.get(agent=scene.agent, date=date(2026, 11, 16))
        assert (day.status, day.incomplete) == ("incomplete", True)
        note = Notification.objects.get(kind="missing_exit", user=scene.agent_user)
        assert "16/11/2026" in note.body
    with time_machine.travel(at(0, 40, day=17), tick=False):
        tasks.missing_exits()  # idempotent: no second notification
    with tenant_context(scene.company.id):
        assert Notification.objects.filter(kind="missing_exit").count() == 1


def test_accepted_checkin_updates_the_live_workday(scene, hr_x):
    with time_machine.travel(at(7, 52), tick=False):
        scene.scan(at(7, 52))
    rows = hr_x.get("/api/v1/workdays/", {"agent": str(scene.agent.id)}).json()["results"]
    assert rows[0]["late_minutes"] == 22 and rows[0]["status"] == "late"


def test_absences_are_final_at_end_of_day(scene, hr_x):
    with time_machine.travel(at(23, 35), tick=False):
        tasks.close_day()
    summary = hr_x.get("/api/v1/workdays/summary/", {"agent": str(scene.other_agent.id)}).json()
    assert summary["absences"] == 1


def test_summary_cumulates_lateness(scene, hr_x):
    for day in (16, 17, 18):
        moment = at(7, 45, day=day)
        with time_machine.travel(moment, tick=False):
            scene.scan(moment)
    summary = hr_x.get("/api/v1/workdays/summary/", {"agent": str(scene.agent.id)}).json()
    assert (summary["late_count"], summary["late_minutes"]) == (3, 45)


def test_rg14_closed_period_is_frozen_until_reopened(
    scene, admin_x, hr_x, make_client, django_capture_on_commit_callbacks
):
    period = hr_x.post("/api/v1/periods/", {"month": "2026-11-01"}, format="json").json()
    with time_machine.travel(at(23, 50, day=30), tick=False):
        hr = make_client(scene.company, Role.ADMIN)
        with django_capture_on_commit_callbacks(execute=True):
            closing = hr.post(f"/api/v1/periods/{period['id']}/close/")
        assert closing.status_code == 202  # recomputed and frozen by a background job
        listed = hr.get("/api/v1/periods/").json()["results"]
        assert [p["status"] for p in listed if p["id"] == period["id"]] == ["closed"]
        frozen = hr.post(
            "/api/v1/workdays/recompute/",
            {"start": "2026-11-16", "end": "2026-11-16"},
            format="json",
        )
    assert frozen.status_code == 200
    assert (
        scene.agent_client.post(
            f"/api/v1/periods/{period['id']}/reopen/", {"reason": "Erreur"}, format="json"
        ).status_code
        == 403
    )
    res = admin_x.post(
        f"/api/v1/periods/{period['id']}/reopen/", {"reason": "Erreur de paie"}, format="json"
    )
    assert res.json()["status"] == "open"
    from apps.audit.models import AuditLog

    with tenant_context(scene.company.id):
        assert AuditLog.objects.filter(action="period.reopened").exists()


def test_dashboard_today_kpis(scene, make_client):
    with time_machine.travel(at(7, 52), tick=False):
        scene.scan(at(7, 52))
    with time_machine.travel(at(9, 0), tick=False):
        body = make_client(scene.company, Role.ADMIN).get("/api/v1/dashboard/today/").json()
    assert body["kpis"]["present"] == 1
    assert body["kpis"]["late"] == 1
    assert body["kpis"]["absent"] == 1  # the other agent was expected at 07:30
    assert body["recent"][0]["agent_name"].startswith("Aya")
    assert body["sites"][0]["present"] == 1


def test_dashboard_names_the_late_and_the_absent(scene, make_client):
    with time_machine.travel(at(7, 52), tick=False):
        scene.scan(at(7, 52))
    with time_machine.travel(at(9, 0), tick=False):
        body = make_client(scene.company, Role.ADMIN).get("/api/v1/dashboard/today/").json()
    late = body["people"]["late"]
    assert [p["name"] for p in late] == [scene.agent.full_name]
    assert late[0]["minutes"] == 22 and late[0]["site"] == "Plateau"
    assert [p["name"] for p in body["people"]["absent"]] == [scene.other_agent.full_name]
    assert body["todo"] == {"pending_requests": 0, "missing_exits": 0}


def test_dashboard_compares_with_last_week_at_the_same_hour(scene, make_client):
    with time_machine.travel(at(7, 40, day=9), tick=False):
        scene.scan(at(7, 40, day=9))  # Monday 9 November, the week before
    with time_machine.travel(at(7, 30, day=16), tick=False):
        early = make_client(scene.company, Role.ADMIN).get("/api/v1/dashboard/today/").json()
    with time_machine.travel(at(9, 0, day=16), tick=False):
        later = make_client(scene.company, Role.ADMIN).get("/api/v1/dashboard/today/").json()
    assert early["trend"]["present"] == 0  # at 07:30 last week, nobody had arrived yet
    assert later["trend"] == {"date": "2026-11-09", "present": 1, "late": 0}


def test_dashboard_lists_yesterday_missing_exits(scene, make_client):
    with time_machine.travel(at(7, 31), tick=False):
        scene.scan(at(7, 31))
    with time_machine.travel(at(9, 0, day=17), tick=False):
        body = make_client(scene.company, Role.ADMIN).get("/api/v1/dashboard/today/").json()
    assert body["todo"]["missing_exits"] == 1


def test_dashboard_filters_by_site(scene, make_client):
    other_site = factories.SiteFactory(company=scene.company, name="Cocody")
    with time_machine.travel(at(7, 52), tick=False):
        scene.scan(at(7, 52))
    with time_machine.travel(at(9, 0), tick=False):
        client = make_client(scene.company, Role.ADMIN)
        mine = client.get(f"/api/v1/dashboard/today/?site={scene.site.id}").json()
        empty = client.get(f"/api/v1/dashboard/today/?site={other_site.id}").json()
        wrong = client.get("/api/v1/dashboard/today/?site=pas-un-id")
    assert mine["kpis"]["present"] == 1 and mine["kpis"]["agents"] == 2
    assert empty["kpis"] == {**empty["kpis"], "present": 0, "agents": 0, "absent": 0}
    assert [s["name"] for s in empty["sites"]] == ["Cocody"] and empty["kiosks"] == []
    assert wrong.status_code == 400


def test_dashboard_query_count_does_not_grow_with_absent_agents(
    scene, make_client, django_assert_max_num_queries
):
    with time_machine.travel(at(9, 0), tick=False):
        client = make_client(scene.company, Role.ADMIN)
        client.get("/api/v1/dashboard/today/")  # warm-up (sessions, caches)
        factories.AgentFactory.create_batch(
            30, company=scene.company, site=scene.site, schedule=scene.agent.schedule
        )
        with django_assert_max_num_queries(40):
            body = client.get("/api/v1/dashboard/today/").json()
    assert body["kpis"]["absent"] == 32


def test_arrivals_chart_covers_night_arrivals(scene, make_client):
    """Office hours by default, widened to the hours that had arrivals (night shifts)."""
    with time_machine.travel(at(21, 30), tick=False):
        scene.scan(at(21, 30))
        body = make_client(scene.company, Role.ADMIN).get("/api/v1/dashboard/today/").json()
    hours = {h["hour"]: h["count"] for h in body["arrivals_by_hour"]}
    assert hours[21] == 1
    assert min(hours) == 5 and max(hours) == 21


def test_an_agent_has_no_dashboard(scene):
    assert scene.agent_client.get("/api/v1/dashboard/today/").status_code == 403


def test_absence_alert_at_h_plus_30(scene, hr_x):
    with time_machine.travel(at(8, 5), tick=False):
        tasks.absence_alerts()
        tasks.absence_alerts()
    with tenant_context(scene.company.id):
        alerts = Notification.objects.filter(kind="absent_alert")
        assert alerts.count() == 2  # both agents, once each, to HR (no unit manager)


@pytest.mark.asyncio
async def test_websocket_requires_a_staff_token():
    communicator = WebsocketCommunicator(
        application,
        "/ws/dashboard/",
        headers=[(b"origin", b"http://localhost"), (b"host", b"localhost")],
        subprotocols=["pointqr.v1", "bearer.invalid"],
    )
    connected, _code = await communicator.connect()
    assert not connected
    await communicator.disconnect()


@pytest.mark.django_db(transaction=True)
@pytest.mark.asyncio
async def test_websocket_receives_checkin_events(company_x):
    from asgiref.sync import sync_to_async
    from channels.layers import get_channel_layer

    from apps.attendance.events import company_group

    user = await sync_to_async(factories.make_user)(company_x, Role.ADMIN)
    token = (await sync_to_async(issue_tokens)(user, mfa=True)).access
    communicator = WebsocketCommunicator(
        application,
        "/ws/dashboard/",
        headers=[(b"origin", b"http://localhost"), (b"host", b"localhost")],
        subprotocols=["pointqr.v1", f"bearer.{token}"],
    )
    connected, protocol = await communicator.connect()
    assert connected and protocol == "pointqr.v1"
    assert (await communicator.receive_json_from())["event"] == "hello"
    await get_channel_layer().group_send(
        company_group(company_x.id),
        {"type": "dashboard.event", "event": "checkin.accepted", "payload": {"agent_name": "Aya"}},
    )
    message = await communicator.receive_json_from()
    assert message == {"event": "checkin.accepted", "payload": {"agent_name": "Aya"}}
    await communicator.disconnect()


@pytest.mark.asyncio
async def test_websocket_ignores_a_token_in_the_url():
    """Query strings are logged by proxies: a token there is refused."""
    from rest_framework_simplejwt.tokens import AccessToken

    access = AccessToken()
    access["user_id"] = "00000000-0000-0000-0000-000000000001"
    access["company_id"] = "00000000-0000-0000-0000-000000000002"
    token = str(access)
    communicator = WebsocketCommunicator(
        application,
        f"/ws/dashboard/?token={token}",
        headers=[(b"origin", b"http://localhost"), (b"host", b"localhost")],
    )
    connected, _ = await communicator.connect()
    assert not connected
    await communicator.disconnect()


def test_schedule_assignment_and_exception_precedence(company_x):
    from apps.schedules.selectors import schedule_for, schedules_for

    default = factories.ScheduleFactory(company=company_x, name="Normal")
    ramadan = factories.ScheduleFactory(company=company_x, name="Ramadan", start_time=time(8))
    night = factories.ScheduleFactory(
        company=company_x, name="Nuit", start_time=time(20), end_time=time(6)
    )
    agent = factories.AgentFactory(company=company_x, schedule=default)
    today = date(2026, 11, 16)
    factories.ScheduleExceptionFactory(
        company=company_x, schedule=ramadan, start_date=today, end_date=today + timedelta(days=10)
    )
    with tenant_context(company_x.id):
        assert schedule_for(agent, today) == ramadan
        assert schedule_for(agent, today - timedelta(days=1)) == default
        # The batch version used by the dashboard agrees.
        assert schedules_for([agent], today) == {agent.id: ramadan}
    factories.ScheduleAssignmentFactory(
        company=company_x, agent=agent, schedule=night, start_date=today, end_date=today
    )
    with tenant_context(company_x.id):
        assert schedule_for(agent, today) == night
        assert schedules_for([agent], today) == {agent.id: night}


def test_national_holidays_are_read_only_but_company_days_editable(admin_x, company_x):
    rows = admin_x.get("/api/v1/holidays/", {"year": 2026}).json()["results"]
    national = next(r for r in rows if r["label"] == "Fête de l'Indépendance")
    assert national["national"] is True and national["date"] == "2026-08-07"
    assert (
        admin_x.patch(
            f"/api/v1/holidays/{national['id']}/", {"label": "x"}, format="json"
        ).status_code
        == 409
    )
    own = admin_x.post(
        "/api/v1/holidays/", {"date": "2026-12-24", "label": "Veille de Noël"}, format="json"
    )
    assert own.status_code == 201 and own.json()["national"] is False


def test_holiday_overrides_lateness(scene):
    factories.HolidayFactory(company=scene.company, date=date(2026, 11, 16), label="Pont")
    with time_machine.travel(at(9, 0), tick=False):
        scene.scan(at(9, 0))
    with tenant_context(scene.company.id):
        day = WorkDay.objects.get(agent=scene.agent, date=date(2026, 11, 16))
        assert (day.status, day.late_minutes) == ("holiday", 0)


def test_phone_state_tells_the_agent_what_to_do(scene):
    """RG-13 on the agent app: this phone, another phone (change to request), change pending."""
    client = scene.agent_client

    def state(device: str) -> str:
        return client.get("/api/v1/mobile/status/", {"device_id": device}).json()["phone_state"]

    assert state("phone-aya") == "this"
    assert state("new-phone") == "other"
    refused = client.post("/api/v1/mobile/activate/", {"device_id": "new-phone"}, format="json")
    assert refused.status_code == 409 and refused.json()["code"] == "device_change_pending"
    assert state("new-phone") == "change_pending"
    assert state("third-phone") == "other"
    # The pending request follows the phone that asked last.
    client.post("/api/v1/mobile/activate/", {"device_id": "third-phone"}, format="json")
    assert state("third-phone") == "change_pending"
    assert state("new-phone") == "other"


def test_no_absence_before_the_agent_joined(scene, make_client):
    """A recent hire is not absent on the days before they were created in PointQR."""
    from apps.attendance import workdays

    newcomer = factories.AgentFactory(
        company=scene.company, schedule=scene.agent.schedule, joined=at(12, 0, day=18)
    )
    with time_machine.travel(at(23, 0, day=19), tick=False), tenant_context(scene.company.id):
        workdays.recompute_range(date(2026, 11, 16), date(2026, 11, 19), agents=[newcomer])
        statuses = dict(WorkDay.objects.filter(agent=newcomer).values_list("date", "status"))
    assert date(2026, 11, 17) not in statuses  # before joining: nothing
    assert statuses[date(2026, 11, 19)] == "absent"  # after joining: a real absence


def test_scan_reminders_morning_then_evening_once_each(scene):
    # Day starts at 07:30: the morning reminder goes out in the hour before.
    with time_machine.travel(at(6, 45), tick=False):
        tasks.scan_reminders()
        tasks.scan_reminders()  # idempotent
    with tenant_context(scene.company.id):
        morning = Notification.objects.filter(kind="reminder", link__endswith="rappel=arrivee")
        assert morning.count() == 2  # both agents
        assert "07:30" in morning.first().body
    with time_machine.travel(at(7, 31), tick=False):
        scene.scan(at(7, 31))  # only Aya comes in
    # Day ends at 16:30: only agents still inside are reminded to scan out.
    with time_machine.travel(at(16, 25), tick=False):
        tasks.scan_reminders()
        tasks.scan_reminders()
    with tenant_context(scene.company.id):
        evening = Notification.objects.filter(kind="reminder", link__endswith="rappel=depart")
        assert list(evening.values_list("user", flat=True)) == [scene.agent_user.id]


def test_scan_reminders_skip_agents_already_in_and_disabled_companies(scene):
    with time_machine.travel(at(7, 0), tick=False):
        scene.scan(at(7, 0))
        tasks.scan_reminders()
    with tenant_context(scene.company.id):
        assert list(
            Notification.objects.filter(kind="reminder").values_list("user", flat=True)
        ) == [scene.other_user.id]
    scene.company.scan_reminders_enabled = False
    scene.company.save()
    with time_machine.travel(at(16, 30), tick=False):
        tasks.scan_reminders()
    with tenant_context(scene.company.id):
        assert Notification.objects.filter(kind="reminder").count() == 1


# --- night teams, corrections and days off ----------------------------------------------------


def _on_nights(scene, *, rotation=False):
    night = factories.ScheduleFactory(
        company=scene.company, start_time=time(20, 0), end_time=time(6, 0)
    )
    with tenant_context(scene.company.id):
        for agent in (scene.agent, scene.other_agent):
            if rotation:
                ScheduleAssignment.objects.create(
                    agent=agent,
                    schedule=night,
                    start_date=date(2026, 11, 16),
                    end_date=date(2026, 11, 18),
                )
            else:
                agent.schedule = night
                agent.save()


def _nightly_jobs(day):
    with time_machine.travel(at(23, 30, day=day), tick=False):
        tasks.close_day()
    with time_machine.travel(at(0, 20, day=day + 1), tick=False):
        tasks.missing_exits()


def _scan(scene, moment):
    with time_machine.travel(moment, tick=False):
        body = scene.scan(moment).json()
    assert body["result"] == "accepted", body
    return body["direction"]


@pytest.mark.parametrize("rotation", [False, True])
def test_night_shifts_are_closed_the_next_morning(scene, rotation):
    _on_nights(scene, rotation=rotation)
    assert _scan(scene, at(19, 58)) == "in"  # and never leaves; the other agent never comes
    _nightly_jobs(16)
    monday = date(2026, 11, 16)
    with time_machine.travel(at(6, 40, day=17), tick=False):
        tasks.close_late_shifts()  # too early: one hour is left to scan the exit (RG-05)
    with tenant_context(scene.company.id):
        assert not WorkDay.objects.get(agent=scene.agent, date=monday).incomplete
    with time_machine.travel(at(7, 40, day=17), tick=False):
        tasks.close_late_shifts()
        tasks.close_late_shifts()
    with tenant_context(scene.company.id):
        assert WorkDay.objects.get(agent=scene.agent, date=monday).status == "incomplete"
        assert WorkDay.objects.get(agent=scene.other_agent, date=monday).status == "absent"
        notes = Notification.objects.filter(kind="missing_exit")
        assert [n.user_id for n in notes] == [scene.agent_user.id]


@pytest.mark.parametrize("rotation", [False, True])
def test_consecutive_nights_alternate_entry_and_exit(scene, rotation):
    _on_nights(scene, rotation=rotation)
    seen = []
    for day in (16, 17):
        seen.append(_scan(scene, at(19, 58, day=day)))
        _nightly_jobs(day)
        seen.append(_scan(scene, at(6, 5, day=day + 1)))
        with time_machine.travel(at(7, 40, day=day + 1), tick=False):
            tasks.close_late_shifts()
    assert seen == ["in", "out", "in", "out"]
    with tenant_context(scene.company.id):
        days = WorkDay.objects.filter(agent=scene.agent, date__lte=date(2026, 11, 17))
        assert [d.status for d in days] == ["present", "present"]
        assert not Notification.objects.filter(kind="missing_exit").exists()


def test_the_evening_scan_is_an_exit_after_the_entry_was_corrected(scene, hr_x):
    with time_machine.travel(at(7, 50), tick=False):
        checkin = scene.scan(at(7, 50)).json()["id"]
    with tenant_context(scene.company.id), time_machine.travel(at(9, 0), tick=False):
        original = CheckIn.objects.get(id=checkin)
        corrections.correct(
            company=scene.company,
            agent=scene.agent,
            author=None,
            reason="Borne en panne",
            effective_ts=at(7, 31),
            direction="in",
            original=original,
        )
    with time_machine.travel(at(16, 35), tick=False):
        status = scene.agent_client.get("/api/v1/mobile/status/").json()
        assert status["next_direction"] == "out"
    assert _scan(scene, at(16, 35)) == "out"


def test_no_absence_alert_on_a_holiday(scene, hr_x):
    factories.HolidayFactory(company=scene.company, date=date(2026, 11, 16), label="Pont")
    with time_machine.travel(at(8, 5), tick=False):
        tasks.absence_alerts()
    with tenant_context(scene.company.id):
        assert not Notification.objects.filter(kind="absent_alert").exists()


def test_no_absence_alert_for_an_approved_absence(scene, hr_x):
    with tenant_context(scene.company.id):
        Request.objects.create(
            agent=scene.agent,
            category=Request.Category.ABSENCE,
            target_date=date(2026, 11, 16),
            status=Request.Status.APPROVED,
        )
    with time_machine.travel(at(8, 5), tick=False):
        tasks.absence_alerts()
    with tenant_context(scene.company.id):
        alerts = Notification.objects.filter(kind="absent_alert")
        assert {a.title for a in alerts} == {f"{scene.other_agent.full_name} n'a pas pointé"}


def test_one_broken_company_does_not_stop_the_jobs_of_the_others(scene):
    broken = factories.CompanyFactory(legal_name="AAA", slug="aaa", code="AAAA")
    type(broken).objects.filter(id=broken.id).update(timezone="Mars/Base")
    with (
        time_machine.travel(at(23, 35), tick=False),
        pytest.raises(RuntimeError, match="AAAA"),  # the task is reported as failed
    ):
        tasks.close_day()
    with tenant_context(scene.company.id):
        assert WorkDay.objects.filter(date=date(2026, 11, 16), status="absent").count() == 2


@pytest.mark.parametrize("name", ["Mars/Base", "../etc/passwd", "Africa"])
def test_an_unknown_timezone_is_refused(admin_x, name):
    res = admin_x.patch("/api/v1/settings/company/", {"timezone": name}, format="json")
    assert res.status_code == 400 and "timezone" in res.json()["errors"]
    ok = admin_x.patch("/api/v1/settings/company/", {"timezone": "Africa/Douala"}, format="json")
    assert ok.status_code == 200
