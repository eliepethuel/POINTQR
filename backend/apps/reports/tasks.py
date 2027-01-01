"""Background report generation with progress, and scheduled e-mails (EF-36, EF-38)."""

import logging
import time
from datetime import date, datetime, timedelta
from typing import Any
from zoneinfo import ZoneInfo

from celery import shared_task
from django.core.files.base import ContentFile
from django.utils import timezone

from apps.accounts.models import User
from apps.tenancy.context import tenant_context
from apps.tenancy.models import Company
from apps.tenancy.scoping import for_each_active_company, for_each_company
from common.emails import send_to_each

from . import generators
from .models import ReportJob, ReportSchedule

logger = logging.getLogger(__name__)

BUILDERS: dict[str, tuple[Any, str]] = {
    ReportJob.Kind.PUNCTUALITY: (generators.punctuality_xlsx, "xlsx"),
    ReportJob.Kind.PAYROLL: (generators.payroll_xlsx, "xlsx"),
    ReportJob.Kind.CHECKINS: (generators.checkins_csv, "csv"),
    ReportJob.Kind.MONTHLY_SHEET: (generators.monthly_sheet_pdf, "pdf"),
    ReportJob.Kind.BADGES: (generators.badges_pdf, "pdf"),
    ReportJob.Kind.FULL_EXPORT: (generators.full_export_zip, "zip"),
}

#: What the downloaded and e-mailed files are called (no accents: safe on every system).
FILE_LABELS: dict[str, str] = {
    ReportJob.Kind.PUNCTUALITY: "ponctualite",
    ReportJob.Kind.PAYROLL: "elements-de-paie",
    ReportJob.Kind.CHECKINS: "pointages",
    ReportJob.Kind.MONTHLY_SHEET: "feuille-de-presence",
    ReportJob.Kind.BADGES: "badges",
    ReportJob.Kind.FULL_EXPORT: "export-complet",
}


def build(job: ReportJob) -> ReportJob:
    company = Company.objects.get(id=job.company_id)
    builder, ext = BUILDERS[job.kind]
    started = time.perf_counter()
    job.status, job.progress = ReportJob.Status.RUNNING, 5
    job.save(update_fields=["status", "progress", "updated_at"])

    def progress(value: int) -> None:
        ReportJob.objects.filter(id=job.id).update(progress=min(99, value))

    try:
        content = builder(
            company,
            job.start,
            job.end,
            unit_id=job.org_unit_id,
            agent_id=job.agent_id,
            progress=progress,
        )
        parts = [FILE_LABELS[job.kind], company.slug]
        if job.start and job.end:
            parts.append(f"{job.start:%Y-%m-%d}_au_{job.end:%Y-%m-%d}")
        job.filename = f"{'_'.join(parts)}.{ext}"
        job.file.save(job.filename, ContentFile(content), save=False)
        job.status, job.progress = ReportJob.Status.DONE, 100
    except Exception as exc:  # the job is marked failed, the error is shown to the user
        logger.exception("Report %s failed", job.id)
        job.status, job.error = ReportJob.Status.FAILED, str(exc)[:500]
    job.finished_at = timezone.now()
    job.duration_ms = int((time.perf_counter() - started) * 1000)
    job.save()
    return job


@shared_task(name="reports.generate")
def generate(company_id: str, job_id: str) -> str:
    with tenant_context(company_id):
        job = ReportJob.objects.get(id=job_id)
        return build(job).status


DEFAULT_PERIOD: dict[str, str] = {
    ReportSchedule.Frequency.DAILY.value: ReportSchedule.Period.PREVIOUS_DAY.value,
    ReportSchedule.Frequency.WEEKLY.value: ReportSchedule.Period.PREVIOUS_WEEK.value,
    ReportSchedule.Frequency.MONTHLY.value: ReportSchedule.Period.PREVIOUS_MONTH.value,
}


def period_for(schedule: ReportSchedule, today: date) -> tuple[date, date]:
    """The dates the report covers, sent on ``today``."""
    period = schedule.period or DEFAULT_PERIOD.get(str(schedule.frequency), "previous_month")
    yesterday = today - timedelta(days=1)
    if period == ReportSchedule.Period.PREVIOUS_DAY:
        return yesterday, yesterday
    if period == ReportSchedule.Period.PREVIOUS_WEEK:
        end = today - timedelta(days=today.weekday() + 1)  # last Sunday
        return end - timedelta(days=6), end
    if period == ReportSchedule.Period.LAST_7_DAYS:
        return today - timedelta(days=7), yesterday
    if period == ReportSchedule.Period.LAST_30_DAYS:
        return today - timedelta(days=30), yesterday
    if period == ReportSchedule.Period.MONTH_TO_DATE and today.day > 1:
        return today.replace(day=1), yesterday
    end = today.replace(day=1) - timedelta(days=1)  # previous month
    return end.replace(day=1), end


def is_due(schedule: ReportSchedule, now: datetime) -> bool:
    """Due today (company time), from its hour on, and not already sent today."""
    today = now.date()
    if not schedule.is_active or now.hour < schedule.hour:
        return False
    if (
        schedule.last_sent_at is not None
        and schedule.last_sent_at.astimezone(now.tzinfo).date() >= today
    ):
        return False
    if schedule.frequency == ReportSchedule.Frequency.WEEKLY:
        return today.weekday() == schedule.weekday
    if schedule.frequency == ReportSchedule.Frequency.MONTHLY:
        if schedule.day_of_month == 0:  # last day of the month
            return (today + timedelta(days=1)).day == 1
        return today.day == schedule.day_of_month
    return True


def next_send(schedule: ReportSchedule, now: datetime) -> datetime | None:
    """When the schedule will send next (company time), within the coming two months."""
    probe = schedule.last_sent_at
    for offset in range(0, 63):
        day = now.date() + timedelta(days=offset)
        moment = datetime.combine(day, datetime.min.time(), tzinfo=now.tzinfo).replace(
            hour=schedule.hour
        )
        if moment < now.replace(minute=0, second=0, microsecond=0):
            continue
        schedule.last_sent_at = probe
        if is_due(schedule, moment):
            return moment
    return None


def send(schedule: ReportSchedule, company: Company, today: date) -> bool:
    """Builds the chosen reports and e-mails them together; True when sent.

    A report that fails does not hold back the others: the e-mail names the missing one.
    """
    start, end = period_for(schedule, today)
    jobs = [
        build(ReportJob.objects.create(kind=kind, start=start, end=end))
        for kind in schedule.report_kinds
    ]
    schedule.last_sent_at = timezone.now()
    schedule.save(update_fields=["last_sent_at", "updated_at"])
    done = [job for job in jobs if job.status == ReportJob.Status.DONE]
    if not done or not schedule.recipients:
        return False
    attachments = []
    for job in done:
        with job.file.open("rb") as content:
            attachments.append((job.filename, content.read()))
    send_to_each(
        [(address, _name_of(address)) for address in schedule.recipients],
        _subject(done, start, end),
        _body(company, done, [job for job in jobs if job not in done], start, end),
        attachments=attachments,
        title="Votre rapport est prêt" if len(done) == 1 else "Vos rapports sont prêts",
    )
    return True


def _name_of(address: str) -> str:
    """Recipients are typed freely: the name is known when the address has an account here."""
    user = User.objects.filter(email__iexact=address).exclude(display_name="").first()
    return user.display_name if user else ""


def _subject(done: list[ReportJob], start: date, end: date) -> str:
    title = done[0].get_kind_display() if len(done) == 1 else f"{len(done)} rapports"
    return f"[PointQR] {title} du {start:%d/%m} au {end:%d/%m/%Y}"


def _body(
    company: Company, done: list[ReportJob], failed: list[ReportJob], start: date, end: date
) -> str:
    covered = f"de {company.legal_name}, du {start:%d/%m/%Y} au {end:%d/%m/%Y}"
    if len(done) == 1:
        text = f"Veuillez trouver ci-joint le rapport « {done[0].get_kind_display()} » {covered}."
    else:
        names = "\n".join(f"- {job.get_kind_display()}" for job in done)
        text = f"Veuillez trouver ci-joint les rapports {covered} :\n\n{names}"
    if failed:
        names = "\n".join(f"- {job.get_kind_display()}" for job in failed)
        text += f"\n\nN'ont pas pu être générés cette fois-ci :\n\n{names}"
    return text


@shared_task(name="reports.send_due")
def send_due() -> list[int]:
    """Every hour: the schedules whose day and hour have come, in each company's time zone."""

    def run(company: Company) -> int:
        now = timezone.now().astimezone(ZoneInfo(company.timezone or "Africa/Abidjan"))
        sent = 0
        for schedule in ReportSchedule.objects.filter(is_active=True):
            if is_due(schedule, now) and send(schedule, company, now.date()):
                sent += 1
        return sent

    return for_each_active_company(run)


@shared_task(name="reports.send_scheduled")
def send_scheduled(frequency: str = "") -> list[int]:
    """Former Monday / 1st-of-month entries of the scheduler: now the hourly check."""
    return send_due()


@shared_task(name="reports.send_one")
def send_one(company_id: str, schedule_id: str) -> bool:
    """« Envoyer maintenant »: one schedule, right away, for its usual period."""
    with tenant_context(company_id):
        company = Company.objects.get(id=company_id)
        schedule = ReportSchedule.objects.get(id=schedule_id)
        today = timezone.now().astimezone(ZoneInfo(company.timezone or "Africa/Abidjan")).date()
        return send(schedule, company, today)


@shared_task(name="reports.retention_purge")
def retention_purge() -> list[dict[str, int]]:
    """Minimisation (ENF-04): raw GPS removed after N months, check-ins deleted after N years.

    Suspended and archived companies too: their data ages like the others'.
    """
    from django.db import connection

    def run(company: Company) -> dict[str, int]:
        now = timezone.now()
        gps_before = now - timedelta(days=30 * company.retention_gps_months)
        rows_before = now - timedelta(days=365 * company.retention_checkins_years)
        with connection.cursor() as cursor:
            # The append-only trigger only lets this flag through, for these two operations.
            cursor.execute("SELECT set_config('app.retention_purge', 'on', true)")
            cursor.execute(
                "UPDATE attendance_checkin SET latitude = NULL, longitude = NULL, accuracy_m = NULL "
                "WHERE effective_ts < %s AND latitude IS NOT NULL",
                [gps_before],
            )
            gps = cursor.rowcount
            cursor.execute(
                "DELETE FROM attendance_checkin WHERE effective_ts < %s "
                "AND NOT EXISTS (SELECT 1 FROM attendance_checkin c2 "
                "WHERE c2.corrects_id = attendance_checkin.id) "
                "AND NOT EXISTS (SELECT 1 FROM requests_app_request r "
                "WHERE r.target_checkin_id = attendance_checkin.id "
                "OR r.resulting_checkin_id = attendance_checkin.id)",
                [rows_before],
            )
            deleted = cursor.rowcount
            cursor.execute("SELECT set_config('app.retention_purge', '', true)")
        return {"gps_anonymised": gps, "checkins_deleted": deleted}

    return for_each_company(run)
