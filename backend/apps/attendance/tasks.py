"""Scheduled jobs (Celery beat): absences, missing exits, H+30 alerts (RG-04, RG-05, EF-27)."""

from datetime import date, datetime, time, timedelta
from zoneinfo import ZoneInfo

from celery import shared_task
from django.db.models import DateTimeField, ExpressionWrapper, F
from django.utils import timezone

from apps.notifications.models import Notification
from apps.notifications.services import administrators, notify, notify_agent
from apps.organization.models import Agent
from apps.schedules.selectors import day_schedule, is_holiday
from apps.tenancy.context import tenant_context
from apps.tenancy.models import Company
from apps.tenancy.scoping import for_each_active_company

from . import rules, workdays
from .models import Period, WorkDay

ALERT_DELAY = timedelta(minutes=30)


def _today(company: Company) -> date:
    return timezone.now().astimezone(ZoneInfo(company.timezone)).date()


@shared_task(name="attendance.close_day")
def close_day() -> list[int]:
    """End of the working day: absences become final (RG-04)."""

    def run(company: Company) -> int:
        return workdays.recompute_range(_today(company), _today(company))

    return for_each_active_company(run)


@shared_task(name="attendance.missing_exits")
def missing_exits() -> list[int]:
    """After midnight: yesterday's open entries become « incomplete », agent notified (RG-05)."""

    def run(company: Company) -> int:
        yesterday = _today(company) - timedelta(days=1)
        workdays.recompute_range(yesterday, yesterday)
        return _notify_missing_exits(yesterday)

    return for_each_active_company(run)


def _notify_missing_exits(day: date) -> int:
    count = 0
    for wd in WorkDay.objects.filter(date=day, incomplete=True).select_related("agent"):
        already = Notification.objects.filter(
            kind=Notification.Kind.MISSING_EXIT,
            link=f"/agent?jour={day}",
            user__agent=wd.agent,
        ).exists()
        if already:
            continue
        notify_agent(
            wd.agent,
            Notification.Kind.MISSING_EXIT,
            "Sortie non pointée",
            f"Vous n'avez pas pointé votre sortie le {day:%d/%m/%Y}. "
            "Envoyez une demande de correction.",
            link=f"/agent?jour={day}",
        )
        count += 1
    return count


@shared_task(name="attendance.close_late_shifts")
def close_late_shifts() -> list[int]:
    """Every hour: yesterday's shifts that ended after ``missing_exits`` ran (night teams, RG-15).

    Same outcome as the two jobs above, one hour after the planned end of each shift (RG-05).
    """

    def run(company: Company) -> int:
        yesterday = _today(company) - timedelta(days=1)
        ended = F("planned_end") + rules.MISSING_EXIT_DELAY
        agents = Agent.objects.filter(
            status=Agent.Status.ACTIVE,
            id__in=WorkDay.objects.filter(date=yesterday, planned_end__isnull=False)
            .annotate(ended=ExpressionWrapper(ended, output_field=DateTimeField()))
            .filter(ended__lte=timezone.now(), computed_at__lt=F("ended"))
            .values("agent_id"),
        ).select_related("schedule", "org_unit")
        workdays.recompute_range(yesterday, yesterday, agents=agents)
        return _notify_missing_exits(yesterday)

    return for_each_active_company(run)


@shared_task(name="attendance.absence_alerts")
def absence_alerts() -> list[int]:
    """Manager alert when an expected agent has not checked in 30 minutes after start (EF-27)."""
    from apps.requests_app.models import Request

    def run(company: Company) -> int:
        tz = ZoneInfo(company.timezone)
        now = timezone.now().astimezone(tz)
        today = now.date()
        if is_holiday(today, company.country):
            return 0  # RG-09: nobody is expected
        excused = set(
            Request.objects.filter(
                target_date=today,
                category=Request.Category.ABSENCE,
                status=Request.Status.APPROVED,
            ).values_list("agent_id", flat=True)
        )
        present = set(
            WorkDay.objects.filter(date=today, first_in__isnull=False).values_list(
                "agent_id", flat=True
            )
        )
        sent = 0
        agents = Agent.objects.filter(status=Agent.Status.ACTIVE).select_related(
            "schedule", "org_unit", "org_unit__manager"
        )
        for agent in agents:
            if agent.id in present or agent.id in excused:
                continue
            planned = day_schedule(agent, today, tz)
            if planned is None or not planned.works or planned.start is None:
                continue
            if not planned.start + ALERT_DELAY <= now < planned.start + ALERT_DELAY * 3:
                continue
            link = f"/app/agents/{agent.id}?jour={today}"
            if Notification.objects.filter(kind=Notification.Kind.ABSENT_ALERT, link=link).exists():
                continue
            notify(
                administrators(),
                Notification.Kind.ABSENT_ALERT,
                f"{agent.full_name} n'a pas pointé",
                f"Attendu à {planned.start:%H:%M}, aucun pointage à {now:%H:%M}.",
                link,
            )
            sent += 1
        return sent

    return for_each_active_company(run)


#: Morning reminder: sent in the hour before the planned start.
MORNING_LEAD = timedelta(hours=1)
#: Evening reminder: from 10 minutes before the planned end, for agents still inside.
EVENING_LEAD = timedelta(minutes=10)
EVENING_WINDOW = timedelta(minutes=90)
_SKIPPED_DAYS = {
    WorkDay.Status.HOLIDAY,
    WorkDay.Status.OFF,
    WorkDay.Status.ABSENT_JUSTIFIED,
}


@shared_task(name="attendance.scan_reminders")
def scan_reminders() -> list[int]:
    """Push the agents twice a day: scan on arrival (morning), scan before leaving (evening)."""
    from apps.schedules.selectors import day_schedule_of, schedules_for

    from .models import CheckIn, Direction, Result

    def run(company: Company) -> int:
        if not company.scan_reminders_enabled:
            return 0
        tz = ZoneInfo(company.timezone)
        now = timezone.now().astimezone(tz)
        today = now.date()
        day_start = datetime.combine(today, time.min, tzinfo=tz)
        if is_holiday(today, company.country):
            return 0
        agents = list(
            Agent.objects.filter(status=Agent.Status.ACTIVE, user__is_active=True).select_related(
                "user", "schedule"
            )
        )
        schedules = schedules_for(agents, today)
        days = {
            wd.agent_id: wd
            for wd in WorkDay.objects.filter(date=today, agent__in=agents).only(
                "agent_id", "status", "first_in"
            )
        }
        sent = 0
        for agent in agents:
            planned = day_schedule_of(schedules.get(agent.id), today, tz)
            if planned is None or not planned.works or planned.start is None:
                continue
            day = days.get(agent.id)
            if day is not None and day.status in _SKIPPED_DAYS:
                continue
            checked_in = day is not None and day.first_in is not None
            if planned.start - MORNING_LEAD <= now < planned.start and not checked_in:
                moment, title, body = (
                    "arrivee",
                    "N'oubliez pas de pointer votre arrivée",
                    f"Bonjour ! Votre journée commence à {planned.start:%H:%M}. "
                    "Pensez à scanner le QR code dès votre arrivée.",
                )
            elif (
                planned.end is not None
                and checked_in
                and planned.end - EVENING_LEAD <= now < planned.end + EVENING_WINDOW
            ):
                last = (
                    CheckIn.objects.filter(
                        agent=agent, result=Result.ACCEPTED, effective_ts__gte=day_start
                    )
                    .order_by("-effective_ts")
                    .values_list("direction", flat=True)
                    .first()
                )
                if last == Direction.OUT:
                    continue  # already left
                moment, title, body = (
                    "depart",
                    "N'oubliez pas de pointer votre départ",
                    f"Votre journée se termine à {planned.end:%H:%M}. "
                    "Pensez à scanner le QR code avant de partir.",
                )
            else:
                continue
            link = f"/agent?jour={today}&rappel={moment}"
            already = Notification.objects.filter(
                kind=Notification.Kind.REMINDER, user=agent.user, link=link
            ).exists()
            if already:
                continue
            notify([agent.user], Notification.Kind.REMINDER, title, body, link)
            sent += 1
        return sent

    return for_each_active_company(run)


@shared_task(name="attendance.recompute")
def recompute_task(
    company_id: str, start: str, end: str, agent_ids: list[str] | None = None
) -> int:
    """On-demand recomputation (HR action, rule change)."""
    with tenant_context(company_id):
        agents = Agent.objects.filter(id__in=agent_ids) if agent_ids else None
        return workdays.recompute_range(
            date.fromisoformat(start), date.fromisoformat(end), agents=agents
        )


@shared_task(name="attendance.close_period")
def close_period(company_id: str, period_id: str, user_id: str) -> str:
    """Monthly closing (RG-14): recompute every day of the month, then freeze it."""
    from apps.accounts.models import User
    from apps.audit.services import record

    with tenant_context(company_id):
        period = Period.objects.get(id=period_id)
        if period.status == Period.Status.CLOSED:
            return period.status
        first = period.month
        last = (first.replace(day=28) + timedelta(days=4)).replace(day=1) - timedelta(days=1)
        workdays.recompute_range(first, min(last, timezone.localdate()))
        actor = User.objects.get(id=user_id)
        period.status = Period.Status.CLOSED
        period.closed_at = timezone.now()
        period.closed_by = actor
        period.save()
        record("period.closed", period, actor=actor)
        return period.status
