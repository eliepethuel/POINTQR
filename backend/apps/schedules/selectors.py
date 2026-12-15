"""Which schedule applies to an agent on a given day (rotation → exception → default)."""

from collections.abc import Iterable
from datetime import date
from typing import Any
from zoneinfo import ZoneInfo

from django.db.models import Q

from apps.attendance.rules import DaySchedule, day_schedule_from
from apps.organization.models import Agent

from .models import PublicHoliday, Schedule, ScheduleAssignment, ScheduleException


def schedule_for(agent: Agent, day: date) -> Schedule | None:
    assignment = (
        ScheduleAssignment.objects.filter(agent=agent, start_date__lte=day, end_date__gte=day)
        .select_related("schedule")
        .order_by("-start_date")
        .first()
    )
    if assignment is not None:
        return assignment.schedule
    exception = (
        ScheduleException.objects.filter(start_date__lte=day, end_date__gte=day)
        .filter(Q(org_unit__isnull=True) | Q(org_unit_id=agent.org_unit_id))
        .select_related("schedule")
        .order_by("org_unit_id")  # unit-specific exceptions first (NULLs sort last)
        .first()
    )
    if exception is not None:
        return exception.schedule
    return agent.schedule


def schedules_for(agents: Iterable[Agent], day: date) -> dict[Any, Schedule | None]:
    """``schedule_for`` for many agents in two queries (dashboard of a whole company)."""
    agent_list = list(agents)
    assigned: dict[Any, Schedule] = {}
    rows = (
        ScheduleAssignment.objects.filter(
            agent__in=agent_list, start_date__lte=day, end_date__gte=day
        )
        .select_related("schedule")
        .order_by("agent_id", "-start_date")
    )
    for row in rows:
        assigned.setdefault(row.agent_id, row.schedule)
    exceptions = list(
        ScheduleException.objects.filter(start_date__lte=day, end_date__gte=day)
        .select_related("schedule")
        .order_by("org_unit_id")  # same priority as schedule_for: unit-specific first
    )
    result: dict[Any, Schedule | None] = {}
    for agent in agent_list:
        if agent.id in assigned:
            result[agent.id] = assigned[agent.id]
            continue
        exception = next(
            (e for e in exceptions if e.org_unit_id in (None, agent.org_unit_id)), None
        )
        result[agent.id] = exception.schedule if exception is not None else agent.schedule
    return result


def day_schedule(agent: Agent, day: date, tz: ZoneInfo) -> DaySchedule | None:
    return day_schedule_of(schedule_for(agent, day), day, tz)


def day_schedule_of(schedule: Schedule | None, day: date, tz: ZoneInfo) -> DaySchedule | None:
    """The planned day of an already resolved schedule (see ``schedules_for``)."""
    if schedule is None:
        return None
    return day_schedule_from(
        day=day,
        weekdays=schedule.weekdays,
        start=schedule.start_time,
        end=schedule.end_time,
        tz=tz,
        break_minutes=schedule.break_minutes,
        late_tolerance_min=schedule.late_tolerance_min,
        early_tolerance_min=schedule.early_tolerance_min,
        overtime_threshold_min=schedule.overtime_threshold_min,
    )


def is_holiday(day: date, country: str = "CI") -> bool:
    """Company-specific rows override the national list (a day can be marked as worked)."""
    rows = list(
        PublicHoliday.objects.filter(date=day, country=country).values("company_id", "is_worked")
    )
    own = [r for r in rows if r["company_id"] is not None]
    if own:
        return not own[0]["is_worked"]
    return any(not r["is_worked"] for r in rows)
