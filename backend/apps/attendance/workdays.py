"""Builds WorkDay rows from check-ins with the pure rules (RG-01 to RG-15)."""

from collections.abc import Iterable
from datetime import date, datetime, timedelta
from typing import Any
from zoneinfo import ZoneInfo

from django.db.models import Q
from django.utils import timezone

from apps.organization.models import Agent
from apps.schedules.selectors import day_schedule, is_holiday, work_date_at, work_window
from apps.tenancy.models import Company
from common.exceptions import DomainError

from . import rules
from .models import CheckIn, Period, Result, WorkDay


def _justifications(agent: Agent, day: date) -> rules.Justifications:
    """Approved requests change the status without erasing the check-ins (RG-11, RG-10)."""
    from apps.requests_app.models import Request

    approved = set(
        Request.objects.filter(
            agent=agent, target_date=day, status=Request.Status.APPROVED
        ).values_list("category", flat=True)
    )
    return rules.Justifications(
        late=Request.Category.LATE in approved,
        absence=Request.Category.ABSENCE in approved,
        overtime_validated=Request.Category.OVERTIME in approved,
    )


def is_closed(day: date) -> bool:
    return Period.objects.filter(month=day.replace(day=1), status=Period.Status.CLOSED).exists()


def ensure_open(day: date) -> None:
    """Closed periods (handed over to payroll) can no longer change (RG-14)."""
    if is_closed(day):
        raise DomainError(
            f"La période {day:%m/%Y} est clôturée : demandez sa réouverture à l'administrateur.",
            code="period_closed",
            status_code=409,
        )


def accepted_on(agent: Agent, day: date, tz: ZoneInfo) -> list[CheckIn]:
    """The accepted check-ins of a work date; a night shift reaches the next morning (RG-15)."""
    start, end = work_window(agent, day, tz)
    return list(
        CheckIn.objects.filter(
            agent=agent, result=Result.ACCEPTED, effective_ts__gte=start, effective_ts__lt=end
        ).order_by("effective_ts")
    )


def as_punches(rows: Iterable[CheckIn], tz: ZoneInfo) -> list[rules.Punch]:
    return [
        rules.Punch(
            at=c.effective_ts.astimezone(tz),
            direction=c.direction,
            id=str(c.id),
            corrects=str(c.corrects_id) if c.corrects_id else None,
        )
        for c in rows
    ]


def recompute(
    agent: Agent,
    day: date,
    *,
    company: Company | None = None,
    now: datetime | None = None,
    force: bool = False,
) -> WorkDay | None:
    """(Re)computes one agent's day. Closed periods are left untouched unless ``force``."""
    if not force and is_closed(day):
        return WorkDay.objects.filter(agent=agent, date=day).first()
    company = company or Company.objects.get(id=agent.company_id)
    tz = ZoneInfo(company.timezone or "Africa/Abidjan")
    planned = day_schedule(agent, day, tz) or rules.DaySchedule(works=False)
    punches = as_punches(accepted_on(agent, day, tz), tz)
    # Nobody is absent before joining: no day before the agent was created in PointQR, unless
    # they checked in that day (history imported with real check-ins).
    if not punches and agent.created_at and day < agent.created_at.astimezone(tz).date():
        WorkDay.objects.filter(agent=agent, date=day).delete()
        return None
    result = rules.compute_day(
        planned,
        punches,
        now=(now or timezone.now()).astimezone(tz),
        holiday=is_holiday(day, company.country),
        justifications=_justifications(agent, day),
    )
    defaults: dict[str, Any] = {
        "status": result.status.value,
        "first_in": result.first_in,
        "last_out": result.last_out,
        "planned_start": planned.start,
        "planned_end": planned.end,
        "late_minutes": result.late_minutes,
        "early_leave_minutes": result.early_leave_minutes,
        "worked_minutes": result.worked_minutes,
        "overtime_minutes": result.overtime_minutes,
        "overtime_validated": result.overtime_validated,
        "incomplete": result.incomplete,
    }
    workday, _ = WorkDay.objects.update_or_create(agent=agent, date=day, defaults=defaults)
    return workday


def recompute_range(
    start: date, end: date, *, agents: Iterable[Agent] | None = None, now: datetime | None = None
) -> int:
    count = 0
    agent_list = (
        list(agents)
        if agents is not None
        else list(
            Agent.objects.filter(status=Agent.Status.ACTIVE).select_related("schedule", "org_unit")
        )
    )
    if not agent_list:
        return 0
    company = Company.objects.get(id=agent_list[0].company_id)
    day = start
    while day <= end:
        for agent in agent_list:
            if recompute(agent, day, company=company, now=now) is not None:
                count += 1
        day += timedelta(days=1)
    return count


def work_date_of(checkin: CheckIn, company: Company) -> date:
    tz = ZoneInfo(company.timezone or "Africa/Abidjan")
    local = checkin.effective_ts.astimezone(tz)
    return work_date_at(checkin.agent, local) if checkin.agent else local.date()


def today_queryset(day: date) -> Any:
    return WorkDay.objects.filter(date=day).select_related(
        "agent", "agent__site", "agent__org_unit"
    )


def scope_filter(unit_ids: set[Any] | None) -> Q:
    return Q() if unit_ids is None else Q(agent__org_unit_id__in=unit_ids)
