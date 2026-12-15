"""Read model of the real-time dashboard (EF-25, EF-37): today's KPIs, sites, units, live feed."""

from collections import defaultdict
from datetime import date, datetime, time, timedelta
from typing import Any
from uuid import UUID
from zoneinfo import ZoneInfo

from django.db.models import Count, Q
from django.utils import timezone

from apps.kiosks.models import Kiosk
from apps.organization.models import Agent, OrgUnit, Site
from apps.schedules.selectors import day_schedule_of, schedules_for
from apps.tenancy.models import Company

from .models import CheckIn, Result, WorkDay

LATE_STATUSES = (WorkDay.Status.LATE, WorkDay.Status.LATE_JUSTIFIED)


#: Names listed per KPI (« who is absent ? »): enough for a day, bounded for big companies.
PEOPLE_LIMIT = 100


def today(
    company: Company, unit_ids: set[UUID] | None = None, site_id: UUID | None = None
) -> dict[str, Any]:
    """``unit_ids``: the services in scope (a manager's, or the filter); ``site_id``: a filter."""
    tz = ZoneInfo(company.timezone or "Africa/Abidjan")
    now = timezone.now().astimezone(tz)
    day = now.date()
    agents = Agent.objects.filter(status=Agent.Status.ACTIVE).select_related(
        "schedule", "site", "org_unit"
    )
    if unit_ids is not None:
        agents = agents.filter(org_unit_id__in=unit_ids)
    if site_id is not None:
        agents = agents.filter(site_id=site_id)
    agent_list = list(agents)
    days = {w.agent_id: w for w in WorkDay.objects.filter(date=day, agent__in=agent_list)}
    schedules = schedules_for(
        [a for a in agent_list if not (days.get(a.id) and days[a.id].first_in)], day
    )

    present = late = left_early = on_site = absent = expected = 0
    per_site: dict[UUID | None, dict[str, int]] = defaultdict(
        lambda: {"present": 0, "late": 0, "absent": 0}
    )
    people: dict[str, list[dict[str, Any]]] = {"absent": [], "late": []}
    for agent in agent_list:
        wd = days.get(agent.id)
        site_stats = per_site[agent.site_id]
        if wd and wd.first_in:
            present += 1
            site_stats["present"] += 1
            if wd.status in LATE_STATUSES:
                late += 1
                site_stats["late"] += 1
                people["late"].append(_person(agent, wd.first_in, wd.late_minutes))
            if wd.early_leave_minutes:
                left_early += 1
            if wd.last_out is None or (wd.first_in and wd.last_out < wd.first_in):
                on_site += 1
            expected += 1
            continue
        planned = day_schedule_of(schedules.get(agent.id), day, tz)
        if planned and planned.works and planned.start and planned.start <= now:
            expected += 1
            absent += 1
            site_stats["absent"] += 1
            people["absent"].append(_person(agent, planned.start, 0))
    people["late"].sort(key=lambda p: -p["minutes"])
    people["absent"].sort(key=lambda p: p["name"])

    sites = [
        {
            "id": s.id,
            "name": s.name,
            "latitude": float(s.latitude),
            "longitude": float(s.longitude),
            "radius_m": s.radius_m,
            **per_site.get(s.id, {"present": 0, "late": 0, "absent": 0}),
        }
        for s in Site.objects.filter(is_active=True)
        if site_id is None or s.id == site_id
    ]
    start = datetime.combine(day, time.min, tzinfo=tz)
    checkins = CheckIn.objects.filter(effective_ts__gte=start).select_related("agent", "site")
    if unit_ids is not None:
        checkins = checkins.filter(agent__org_unit_id__in=unit_ids)
    if site_id is not None:
        checkins = checkins.filter(site_id=site_id)
    recent = [
        {
            "id": c.id,
            "agent_name": c.agent.full_name if c.agent else "Inconnu",
            "site": c.site.name if c.site else None,
            "direction": c.direction,
            "mode": c.mode,
            "at": c.effective_ts,
            "result": c.result,
            "refusal_code": c.refusal_code,
        }
        for c in checkins.order_by("-effective_ts")[:25]
    ]
    anomalies = checkins.filter(result=Result.REFUSED).count()
    hourly = _hourly_arrivals(day, tz, unit_ids, site_id)
    return {
        "date": day,
        "server_time": now,
        "kpis": {
            "present": present,
            "late": late,
            "absent": absent,
            "left_early": left_early,
            "on_site": on_site,
            "expected": expected,
            "anomalies": anomalies,
            "agents": len(agent_list),
        },
        "sites": sites,
        "units": unit_ranking(day - timedelta(days=29), day, unit_ids, site_id),
        "trend": _last_week(now, unit_ids, site_id),
        "people": {k: v[:PEOPLE_LIMIT] for k, v in people.items()},
        "todo": _todo(day, unit_ids, site_id),
        "recent": recent,
        "arrivals_by_hour": hourly,
        "kiosks": [
            {
                "id": k.id,
                "name": k.name,
                "site": k.site.name,
                "status": k.status,
                "online": bool(
                    k.last_seen_at and timezone.now() - k.last_seen_at < timedelta(minutes=2)
                ),
                "pending": k.pending_offline,
            }
            for k in Kiosk.objects.select_related("site")
            if site_id is None or k.site_id == site_id
        ],
    }


def _person(agent: Agent, at: datetime, minutes: int) -> dict[str, Any]:
    return {
        "id": agent.id,
        "name": agent.full_name,
        "site": agent.site.name if agent.site else None,
        "unit": agent.org_unit.name if agent.org_unit else None,
        "at": at,
        "minutes": minutes,
    }


def _scoped(qs: Any, unit_ids: set[UUID] | None, site_id: UUID | None) -> Any:
    if unit_ids is not None:
        qs = qs.filter(agent__org_unit_id__in=unit_ids)
    if site_id is not None:
        qs = qs.filter(agent__site_id=site_id)
    return qs


def _last_week(now: datetime, unit_ids: set[UUID] | None, site_id: UUID | None) -> dict[str, Any]:
    """Same weekday a week ago, at the same time of day: a fair comparison at 9 a.m."""
    then = now - timedelta(days=7)
    qs = _scoped(WorkDay.objects.filter(date=then.date(), first_in__lte=then), unit_ids, site_id)
    counts = qs.aggregate(present=Count("id"), late=Count("id", filter=Q(status__in=LATE_STATUSES)))
    return {"date": then.date(), "present": counts["present"], "late": counts["late"]}


def _todo(day: date, unit_ids: set[UUID] | None, site_id: UUID | None) -> dict[str, int]:
    """What waits for the HR: requests to decide, yesterday's exits never recorded."""
    from apps.requests_app.models import Request

    requests = _scoped(Request.objects.filter(status=Request.Status.PENDING), unit_ids, site_id)
    missing_exits = _scoped(
        WorkDay.objects.filter(
            date=day - timedelta(days=1), first_in__isnull=False, last_out__isnull=True
        ),
        unit_ids,
        site_id,
    )
    return {"pending_requests": requests.count(), "missing_exits": missing_exits.count()}


def _hourly_arrivals(
    day: date, tz: ZoneInfo, unit_ids: set[UUID] | None, site_id: UUID | None = None
) -> list[dict[str, Any]]:
    start = datetime.combine(day, time.min, tzinfo=tz)
    qs = CheckIn.objects.filter(
        effective_ts__gte=start,
        effective_ts__lt=start + timedelta(days=1),
        result=Result.ACCEPTED,
        direction="in",
    )
    qs = _scoped(qs, unit_ids, site_id)
    buckets: dict[int, int] = defaultdict(int)
    for ts in qs.values_list("effective_ts", flat=True):
        buckets[ts.astimezone(tz).hour] += 1
    # Office hours by default, widened to every hour that had arrivals (night shifts, RG-08).
    first = min([5, *buckets])
    last = max([20, *buckets])
    return [{"hour": h, "count": buckets.get(h, 0)} for h in range(first, last + 1)]


def unit_ranking(
    start: date, end: date, unit_ids: set[UUID] | None = None, site_id: UUID | None = None
) -> list[dict[str, Any]]:
    """Services ranked by punctuality rate over a period (EF-37)."""
    qs = WorkDay.objects.filter(
        date__gte=start, date__lte=end, first_in__isnull=False, agent__org_unit__isnull=False
    )
    qs = _scoped(qs, unit_ids, site_id)
    rows = qs.values("agent__org_unit_id").annotate(
        days=Count("id"), late=Count("id", filter=Q(status__in=LATE_STATUSES))
    )
    names = dict(OrgUnit.objects.values_list("id", "name"))
    ranking = [
        {
            "id": r["agent__org_unit_id"],
            "name": names.get(r["agent__org_unit_id"], "—"),
            "days": r["days"],
            "late": r["late"],
            "punctuality": round(100 * (r["days"] - r["late"]) / r["days"], 1)
            if r["days"]
            else 100.0,
        }
        for r in rows
    ]
    return sorted(ranking, key=lambda r: (-r["punctuality"], r["name"]))
