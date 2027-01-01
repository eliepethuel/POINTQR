"""Reports (EF-34 to EF-38) and acceptance R9: 500 agents monthly report in < 30 s, exact figures."""

import io
import time
from datetime import UTC, date, datetime, timedelta
from datetime import time as dtime
from zoneinfo import ZoneInfo

import pytest
import time_machine
from django.core import mail
from openpyxl import load_workbook

from apps.attendance.models import CheckIn, WorkDay
from apps.organization.models import Agent
from apps.reports import generators, tasks
from apps.reports.models import ReportJob, ReportSchedule
from apps.tenancy.context import tenant_context
from tests import factories

pytestmark = pytest.mark.django_db
TZ = ZoneInfo("Africa/Abidjan")
START, END = date(2026, 10, 1), date(2026, 10, 31)


def _month_of_workdays(company, agents: list[Agent]) -> dict[str, int]:
    """Deterministic month; returns the control totals computed independently."""
    rows, control = [], {"late_count": 0, "late_minutes": 0, "absences": 0, "present": 0}
    day = START
    while day <= END:
        if day.weekday() < 5:
            for i, agent in enumerate(agents):
                if (i + day.day) % 11 == 0:
                    rows.append(
                        WorkDay(company_id=company.id, agent=agent, date=day, status="absent")
                    )
                    control["absences"] += 1
                    continue
                late = 20 if (i + day.day) % 7 == 0 else 0
                start = datetime.combine(day, dtime(7, 30), tzinfo=TZ) + timedelta(minutes=late)
                rows.append(
                    WorkDay(
                        company_id=company.id,
                        agent=agent,
                        date=day,
                        status="late" if late else "present",
                        first_in=start,
                        last_out=start + timedelta(hours=9),
                        late_minutes=late,
                        worked_minutes=480,
                    )
                )
                control["present"] += 1
                if late:
                    control["late_count"] += 1
                    control["late_minutes"] += late
        day += timedelta(days=1)
    with tenant_context(company.id):
        WorkDay.objects.bulk_create(rows, batch_size=5000)
    return control


def test_R9_monthly_report_for_500_agents_under_30_seconds(company_x):
    with tenant_context(company_x.id):
        agents = Agent.objects.bulk_create(
            [
                Agent(
                    company_id=company_x.id,
                    employee_number=f"R{i:04d}",
                    last_name=f"NOM{i}",
                    first_names="Test",
                )
                for i in range(500)
            ]
        )
    control = _month_of_workdays(company_x, agents)
    with tenant_context(company_x.id):
        started = time.perf_counter()
        totals = generators.punctuality(START, END)
        xlsx = generators.punctuality_xlsx(company_x, START, END)
        pdf = generators.monthly_sheet_pdf(company_x, START, END)
        elapsed = time.perf_counter() - started
    assert elapsed < 30, f"{elapsed:.1f} s"
    assert len(totals) == 500
    assert sum(t.late_count for t in totals) == control["late_count"]
    assert sum(t.late_minutes for t in totals) == control["late_minutes"]
    assert sum(t.absences for t in totals) == control["absences"]
    assert sum(t.present for t in totals) == control["present"]
    sheet = load_workbook(io.BytesIO(xlsx)).active
    assert sheet.max_row == 501
    assert sum(row[6].value for row in sheet.iter_rows(min_row=2)) == control["late_minutes"]
    assert pdf.startswith(b"%PDF") and pdf.count(b"/Type /Page\n") + pdf.count(b"/Type /Page ") >= 1


def test_the_monthly_sheet_names_the_days_in_french(company_x, monkeypatch):
    drawn: list[str] = []

    class RecordingCanvas(generators.Canvas):
        def drawString(self, x, y, text, *args, **kwargs):
            drawn.append(text)
            super().drawString(x, y, text, *args, **kwargs)

    monkeypatch.setattr(generators, "Canvas", RecordingCanvas)
    factories.AgentFactory(company=company_x)
    with tenant_context(company_x.id):
        generators.monthly_sheet_pdf(company_x, date(2026, 11, 30), date(2026, 12, 6))
    assert [text for text in drawn if text[-3:] in ("/11", "/12")] == [
        "Lun 30/11",
        "Mar 01/12",
        "Mer 02/12",
        "Jeu 03/12",
        "Ven 04/12",
        "Sam 05/12",
        "Dim 06/12",
    ]


def test_report_job_runs_in_background_and_gives_a_signed_link(
    hr_x, company_x, client, django_capture_on_commit_callbacks
):
    agent = factories.AgentFactory(company=company_x)
    with tenant_context(company_x.id):
        WorkDay.objects.create(agent=agent, date=START, status="late", late_minutes=15)
    with django_capture_on_commit_callbacks(execute=True):
        res = hr_x.post(
            "/api/v1/reports/",
            {"kind": "payroll", "start": "2026-10-01", "end": "2026-10-31"},
            format="json",
        )
    assert res.status_code == 201, res.content
    job = hr_x.get(f"/api/v1/reports/{res.json()['id']}/").json()
    assert (job["status"], job["progress"]) == ("done", 100)
    download = client.get(job["download_url"])
    assert download.status_code == 200
    assert b"".join(download.streaming_content)[:2] == b"PK"  # xlsx (zip)
    assert client.get(job["download_url"].replace("t=", "t=x")).status_code == 404


@pytest.mark.parametrize("kind", ["punctuality", "checkins", "monthly_sheet", "badges"])
def test_every_report_kind_builds(hr_x, company_x, kind, django_capture_on_commit_callbacks):
    factories.AgentFactory(company=company_x)
    body = {"kind": kind, "start": "2026-10-01", "end": "2026-10-31"}
    with django_capture_on_commit_callbacks(execute=True):
        job = hr_x.post("/api/v1/reports/", body, format="json").json()
    assert hr_x.get(f"/api/v1/reports/{job['id']}/").json()["status"] == "done"


def test_scheduled_monthly_report_is_emailed(company_x):
    with tenant_context(company_x.id):
        ReportSchedule.objects.create(
            kind="punctuality", frequency="monthly", recipients=["drh@ministere-x.ci"]
        )
    with time_machine.travel(datetime(2026, 12, 1, 8, 0, tzinfo=UTC), tick=False):
        tasks.send_due()
        tasks.send_due()  # the next hour: already sent today
    assert len(mail.outbox) == 1
    assert mail.outbox[0].attachments[0][0].endswith(".xlsx")
    assert "du 01/11/2026 au 30/11/2026" in mail.outbox[0].body
    with tenant_context(company_x.id):
        assert ReportJob.objects.filter(status="done").count() == 1


ALL_KINDS = ["punctuality", "monthly_sheet", "payroll", "checkins"]


def _send_on_december_first(company, **fields):
    with tenant_context(company.id):
        ReportSchedule.objects.create(
            frequency="monthly", recipients=["drh@ministere-x.ci"], **fields
        )
    with time_machine.travel(datetime(2026, 12, 1, 8, 0, tzinfo=UTC), tick=False):
        tasks.send_due()


def test_the_chosen_reports_leave_in_one_email(company_x):
    factories.AgentFactory(company=company_x)
    _send_on_december_first(company_x, kind="punctuality", kinds=ALL_KINDS)
    assert len(mail.outbox) == 1
    names = [attachment[0] for attachment in mail.outbox[0].attachments]
    assert [name.rsplit(".", 1)[1] for name in names] == ["xlsx", "pdf", "xlsx", "csv"]
    assert [name.split("_", 1)[0] for name in names] == [
        "ponctualite",
        "feuille-de-presence",
        "elements-de-paie",
        "pointages",
    ]
    assert all(name.rsplit(".", 1)[0].endswith("_2026-11-01_au_2026-11-30") for name in names)
    assert "4 rapports" in mail.outbox[0].subject


def test_the_excel_titles_and_names_are_readable():
    name = "KOUASSI-N'GUESSAN Marie-Antoinette"
    title = "Heures supplémentaires validées"
    sheet = load_workbook(io.BytesIO(generators._sheet("Paie", ["Agent", title], [[name, 0]])))[
        "Paie"
    ]
    font = sheet["B1"].font
    assert (sheet["B1"].value, font.name, font.sz) == (title, "Calibri", 11)
    assert sheet.row_dimensions[1].height >= 30
    assert sheet.column_dimensions["A"].width > len(name)
    assert sheet.column_dimensions["B"].width * 2 > len(title)


def test_every_report_kind_has_a_french_file_name():
    assert set(tasks.FILE_LABELS) == set(ReportJob.Kind.values) == set(tasks.BUILDERS)


def test_a_failed_report_does_not_hold_back_the_others(company_x, monkeypatch):
    def broken(*args, **kwargs):
        raise RuntimeError("boom")

    monkeypatch.setitem(tasks.BUILDERS, "payroll", (broken, "xlsx"))
    _send_on_december_first(company_x, kind="punctuality", kinds=["punctuality", "payroll"])
    message = mail.outbox[0]
    assert len(message.attachments) == 1
    assert "pas pu être générés" in message.body
    assert "Éléments variables de paie" in message.body


def test_the_administrator_chooses_one_several_or_all_reports(hr_x, company_x):
    url = "/api/v1/report-schedules/"
    body = {"frequency": "weekly", "recipients": ["drh@ministere-x.ci"]}
    created = hr_x.post(url, {**body, "kinds": ["checkins", "punctuality"]}, format="json")
    assert created.status_code == 201, created.content
    assert created.json()["kinds"] == ["punctuality", "checkins"]
    one = f"{url}{created.json()['id']}/"
    changed = hr_x.patch(one, {"kinds": ALL_KINDS}, format="json")
    assert changed.json()["kinds"] == ALL_KINDS
    paused = hr_x.patch(one, {"is_active": False}, format="json")
    assert paused.json()["kinds"] == ALL_KINDS
    for refused in ({}, {"kinds": []}, {"kinds": ["punctuality", "badges"]}, {"kinds": ["x"]}):
        assert hr_x.post(url, {**body, **refused}, format="json").status_code == 400
    # An application not updated yet still sends a single report.
    old = hr_x.post(url, {**body, "kind": "payroll"}, format="json")
    assert old.json()["kinds"] == ["payroll"]


def test_a_schedule_older_than_the_choice_keeps_its_report(hr_x, company_x):
    with tenant_context(company_x.id):
        ReportSchedule.objects.create(kind="payroll", frequency="weekly", recipients=["a@b.ci"])
    listed = hr_x.get("/api/v1/report-schedules/").json()["results"]
    assert [row["kinds"] for row in listed] == [["payroll"]]


def _due(**fields):
    schedule = ReportSchedule(kind="punctuality", recipients=["a@b.ci"], **fields)
    return lambda when: tasks.is_due(schedule, when)


def test_a_schedule_is_due_on_its_day_and_from_its_hour():
    tz = ZoneInfo("Africa/Abidjan")
    wednesday_18h = datetime(2026, 12, 16, 18, 0, tzinfo=tz)
    weekly = _due(frequency="weekly", weekday=2, hour=18)
    assert weekly(wednesday_18h)
    assert not weekly(wednesday_18h.replace(hour=17))
    assert not weekly(wednesday_18h + timedelta(days=1))
    assert _due(frequency="daily", hour=6)(wednesday_18h)
    last_day = _due(frequency="monthly", day_of_month=0, hour=0)
    assert last_day(datetime(2026, 12, 31, 9, 0, tzinfo=tz))
    assert not last_day(datetime(2026, 12, 30, 9, 0, tzinfo=tz))
    assert _due(frequency="monthly", day_of_month=15, hour=7)(
        datetime(2026, 12, 15, 7, 0, tzinfo=tz)
    )


def test_the_period_covered_follows_the_choice():
    today = date(2026, 12, 17)  # a Thursday

    def covered(**fields):
        return tasks.period_for(ReportSchedule(kind="punctuality", **fields), today)

    assert covered(frequency="daily") == (date(2026, 12, 16), date(2026, 12, 16))
    assert covered(frequency="weekly") == (date(2026, 12, 7), date(2026, 12, 13))
    assert covered(frequency="monthly") == (date(2026, 11, 1), date(2026, 11, 30))
    assert covered(frequency="weekly", period="last_7_days") == (
        date(2026, 12, 10),
        date(2026, 12, 16),
    )
    assert covered(frequency="daily", period="month_to_date") == (
        date(2026, 12, 1),
        date(2026, 12, 16),
    )


def test_the_administrator_programs_and_sends_now(hr_x, company_x):
    body = {
        "kind": "punctuality",
        "frequency": "weekly",
        "weekday": 4,
        "hour": 18,
        "period": "last_7_days",
        "recipients": ["drh@ministere-x.ci"],
    }
    created = hr_x.post("/api/v1/report-schedules/", body, format="json")
    assert created.status_code == 201, created.content
    assert (
        created.json()["next_period"].startswith("le ")
        and " à 18 h, du " in created.json()["next_period"]
    )
    bad = hr_x.post("/api/v1/report-schedules/", {**body, "hour": 25}, format="json")
    assert bad.status_code == 400
    res = hr_x.post(f"/api/v1/report-schedules/{created.json()['id']}/send-now/")
    assert res.status_code == 202
    assert len(mail.outbox) == 1


@pytest.mark.parametrize("status", ["active", "suspended", "archived"])
def test_retention_purge_anonymises_gps_then_deletes(company_x, status):
    import time_machine

    type(company_x).objects.filter(id=company_x.id).update(status=status)
    agent = factories.AgentFactory(company=company_x)
    old = datetime(2020, 1, 6, 7, 30, tzinfo=TZ)
    recent = datetime(2025, 6, 2, 7, 30, tzinfo=TZ)  # 17 months old: kept, GPS removed
    with tenant_context(company_x.id):
        for moment in (old, recent):
            CheckIn(
                agent=agent,
                mode="A",
                trust="high",
                server_ts=moment,
                effective_ts=moment,
                result="accepted",
                direction="in",
                latitude=5.3,
                longitude=-4.0,
            ).save()
    with time_machine.travel(datetime(2026, 11, 20, 2, 0, tzinfo=TZ), tick=False):
        tasks.retention_purge()
    with tenant_context(company_x.id):
        remaining = list(CheckIn.objects.all())
        assert len(remaining) == 1  # older than 5 years: deleted
        assert remaining[0].latitude is None  # older than 12 months: GPS removed


def test_the_next_sending_date_is_shown():
    thursday = datetime(2026, 12, 17, 10, 0, tzinfo=TZ)
    weekly = ReportSchedule(kind="punctuality", frequency="weekly", weekday=2, hour=18)
    assert tasks.next_send(weekly, thursday) == datetime(2026, 12, 23, 18, 0, tzinfo=TZ)
    daily = ReportSchedule(kind="punctuality", frequency="daily", hour=7)
    assert tasks.next_send(daily, thursday) == datetime(2026, 12, 18, 7, 0, tzinfo=TZ)
    month_end = ReportSchedule(kind="punctuality", frequency="monthly", day_of_month=0, hour=20)
    assert tasks.next_send(month_end, thursday) == datetime(2026, 12, 31, 20, 0, tzinfo=TZ)
