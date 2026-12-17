"""Model → factory used by the R8 isolation test. Every API model must be listed here."""

from collections.abc import Callable
from typing import Any

from apps.organization.models import Agent, Device, DeviceChangeRequest, OrgUnit, Site
from apps.tenancy.models import Company
from tests import factories


def _device(company: Company) -> Any:
    return factories.DeviceFactory(company=company, agent=factories.AgentFactory(company=company))


def _device_request(company: Company) -> Any:
    return factories.DeviceChangeRequestFactory(
        company=company, agent=factories.AgentFactory(company=company)
    )


def _kiosk(company: Company) -> Any:
    from apps.kiosks.models import Kiosk
    from apps.tenancy.context import tenant_context
    from common.crypto import encrypt, new_secret_key

    site = factories.SiteFactory(company=company)
    with tenant_context(company.id):
        return Kiosk.objects.create(
            site=site, name="Borne", secret_key=encrypt(new_secret_key()), token_hash="0" * 64
        )


def _checkin(company: Company) -> Any:
    from django.utils import timezone

    from apps.attendance.models import CheckIn
    from apps.tenancy.context import tenant_context

    agent = factories.AgentFactory(company=company)
    with tenant_context(company.id):
        now = timezone.now()
        checkin = CheckIn(
            agent=agent,
            mode="A",
            trust="high",
            server_ts=now,
            effective_ts=now,
            result="accepted",
            direction="in",
        )
        checkin.save()
        return checkin


FACTORIES: dict[type, Callable[[Company], Any]] = {
    Site: lambda c: factories.SiteFactory(company=c),
    OrgUnit: lambda c: factories.OrgUnitFactory(company=c),
    Agent: lambda c: factories.AgentFactory(company=c),
    Device: _device,
    DeviceChangeRequest: _device_request,
}


def _late_registry() -> None:
    from apps.attendance.models import CheckIn
    from apps.kiosks.models import Kiosk

    FACTORIES[Kiosk] = _kiosk
    FACTORIES[CheckIn] = _checkin


_late_registry()


def _phase3_registry() -> None:
    from datetime import date

    from apps.attendance.models import Period, WorkDay
    from apps.notifications.models import Notification
    from apps.schedules.models import PublicHoliday, Schedule, ScheduleAssignment, ScheduleException
    from apps.tenancy.context import tenant_context

    def workday(company: Company) -> Any:
        agent = factories.AgentFactory(company=company)
        with tenant_context(company.id):
            return WorkDay.objects.create(agent=agent, date=date(2026, 11, 16), status="present")

    months = iter(range(1, 10_000))

    def period(company: Company) -> Any:
        n = next(months)
        with tenant_context(company.id):
            return Period.objects.create(month=date(2000 + n // 12, n % 12 + 1, 1))

    def assignment(company: Company) -> Any:
        return factories.ScheduleAssignmentFactory(
            company=company,
            agent=factories.AgentFactory(company=company),
            schedule=factories.ScheduleFactory(company=company),
        )

    def exception(company: Company) -> Any:
        return factories.ScheduleExceptionFactory(
            company=company, schedule=factories.ScheduleFactory(company=company)
        )

    def notification(company: Company) -> Any:
        user = factories.make_user(company, "agent")
        with tenant_context(company.id):
            return Notification.objects.create(user=user, kind="request", title="Test")

    FACTORIES.update(
        {
            WorkDay: workday,
            Period: period,
            Schedule: lambda c: factories.ScheduleFactory(company=c),
            ScheduleAssignment: assignment,
            ScheduleException: exception,
            PublicHoliday: lambda c: factories.HolidayFactory(company=c),
            Notification: notification,
        }
    )


_phase3_registry()


def _phase4_registry() -> None:
    from datetime import date

    from apps.audit.models import AuditLog
    from apps.reports.models import ReportJob, ReportSchedule
    from apps.requests_app.models import Request
    from apps.tenancy.context import tenant_context

    def request(company: Company) -> Any:
        agent = factories.AgentFactory(company=company)
        with tenant_context(company.id):
            return Request.objects.create(
                agent=agent,
                kind="justification",
                category="late",
                target_date=date(2026, 11, 16),
                reason="Test",
            )

    def job(company: Company) -> Any:
        with tenant_context(company.id):
            return ReportJob.objects.create(
                kind="punctuality", start=date(2026, 10, 1), end=date(2026, 10, 31)
            )

    def schedule(company: Company) -> Any:
        with tenant_context(company.id):
            return ReportSchedule.objects.create(
                kind="punctuality", frequency="weekly", recipients=["a@b.ci"]
            )

    def audit(company: Company) -> Any:
        with tenant_context(company.id):
            return AuditLog.objects.create(
                company_id=company.id,
                actor_label="test",
                action="x",
                object_type="t",
                object_id="1",
            )

    FACTORIES.update({Request: request, ReportJob: job, ReportSchedule: schedule, AuditLog: audit})


_phase4_registry()


def _join_registry() -> None:
    from datetime import timedelta

    from django.utils import timezone

    from apps.accounts.models import JoinCode
    from apps.tenancy.context import tenant_context

    codes = iter(range(1, 100_000))

    def join_code(company: Company) -> Any:
        with tenant_context(company.id):
            return JoinCode.objects.create(
                code=f"R8{next(codes):06d}", expires_at=timezone.now() + timedelta(days=1)
            )

    FACTORIES[JoinCode] = join_code


_join_registry()


def _billing_registry() -> None:
    from datetime import date
    from decimal import Decimal

    from apps.billing.models import Invoice, Payment

    refs = iter(range(1, 100_000))

    def payment(company: Company) -> Any:
        n = next(refs)
        return Payment.objects.create(
            company=company,
            reference=f"PQR-R8-{n:06d}",
            kind=Payment.Kind.EXTRA_SITE,
            amount_ht=5000,
            vat_rate=Decimal("18"),
            vat=900,
            amount_ttc=5900,
            method=Payment.Method.TRANSFER,
        )

    def invoice(company: Company) -> Any:
        p = payment(company)
        return Invoice.objects.create(
            company=company,
            payment=p,
            number=f"R8-{p.reference}",
            period_start=date(2026, 1, 1),
            period_end=date(2026, 1, 31),
            label="Test",
            customer={},
            amount_ht=5000,
            vat_rate=Decimal("18"),
            vat=900,
            amount_ttc=5900,
        )

    FACTORIES[Payment] = payment
    FACTORIES[Invoice] = invoice


_billing_registry()


def _control_registry() -> None:
    from apps.control.models import SupportTicket

    numbers = iter(range(1, 100_000))

    def ticket(company: Company) -> Any:
        return SupportTicket.objects.create(
            reference=f"TKT-R8{next(numbers):05d}",
            company=company,
            requester_label="Test",
            subject="Isolation",
            category=SupportTicket.Category.TECHNICAL,
        )

    FACTORIES[SupportTicket] = ticket


_control_registry()
