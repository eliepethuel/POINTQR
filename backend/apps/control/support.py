"""Support tickets between the companies and the PointQR team (Control Center, phase 2)."""

from typing import Any

from django.db import transaction
from django.utils import timezone

from apps.audit.services import record
from apps.tenancy.context import tenant_context
from common.exceptions import DomainError

from .models import SupportTicket, TicketMessage, TicketSequence
from .services import staff_label

CLOSED = {SupportTicket.Status.RESOLVED, SupportTicket.Status.CLOSED}


def _next_reference() -> str:
    with transaction.atomic():
        seq, _ = TicketSequence.objects.select_for_update().get_or_create(id=1)
        seq.last += 1
        seq.save(update_fields=["last"])
        return f"TKT-{seq.last:05d}"


def open_ticket(
    company: Any,
    user: Any,
    *,
    subject: str,
    category: str,
    body: str,
    priority: str = SupportTicket.Priority.NORMAL,
    attachment: Any = None,
    request: Any = None,
) -> SupportTicket:
    label = getattr(user, "display_name", "") or user.username
    ticket = SupportTicket.objects.create(
        reference=_next_reference(),
        company=company,
        created_by=user,
        requester_label=label,
        subject=subject.strip(),
        category=category,
        priority=priority,
    )
    TicketMessage.objects.create(
        ticket=ticket, author=user, author_label=label, body=body.strip(), attachment=attachment
    )
    with tenant_context(company.id):
        record("support.ticket_opened", ticket, actor=user, request=request)
    return ticket


def company_reply(ticket: SupportTicket, user: Any, body: str, attachment: Any = None) -> None:
    if ticket.status == SupportTicket.Status.CLOSED:
        raise DomainError("Ce ticket est fermé : ouvrez une nouvelle demande.", code="closed")
    TicketMessage.objects.create(
        ticket=ticket,
        author=user,
        author_label=getattr(user, "display_name", "") or user.username,
        body=body.strip(),
        attachment=attachment,
    )
    if ticket.status in {SupportTicket.Status.WAITING, SupportTicket.Status.RESOLVED}:
        ticket.status = SupportTicket.Status.OPEN
        ticket.resolved_at = None
    ticket.save(update_fields=["status", "resolved_at", "updated_at"])


def team_reply(
    ticket: SupportTicket,
    staff: Any,
    body: str,
    *,
    internal: bool = False,
    attachment: Any = None,
    request: Any = None,
) -> TicketMessage:
    message = TicketMessage.objects.create(
        ticket=ticket,
        author=staff,
        author_label=staff_label(staff),
        from_team=True,
        internal=internal,
        body=body.strip(),
        attachment=attachment,
    )
    fields = ["updated_at"]
    if not internal:
        if ticket.first_response_at is None:
            ticket.first_response_at = timezone.now()
            fields.append("first_response_at")
        if ticket.status == SupportTicket.Status.OPEN:
            ticket.status = SupportTicket.Status.IN_PROGRESS
            fields.append("status")
        _tell_requester(ticket, f"Réponse de l'équipe PointQR — {ticket.reference}", body)
    ticket.save(update_fields=fields)
    record(
        "platform.ticket_note" if internal else "platform.ticket_replied",
        ticket,
        actor=staff,
        actor_label=staff_label(staff),
        request=request,
    )
    return message


def team_update(
    ticket: SupportTicket, staff: Any, data: dict[str, Any], *, request: Any = None
) -> SupportTicket:
    before = {k: str(getattr(ticket, f"{k}_id" if k == "assigned_to" else k)) for k in data}
    for field, value in data.items():
        setattr(ticket, field, value)
    if "status" in data:
        if data["status"] in CLOSED and ticket.resolved_at is None:
            ticket.resolved_at = timezone.now()
        elif data["status"] not in CLOSED:
            ticket.resolved_at = None
        if data["status"] == SupportTicket.Status.RESOLVED:
            _tell_requester(
                ticket,
                f"Demande résolue — {ticket.reference}",
                "L'équipe PointQR a marqué votre demande comme résolue. Répondez-y si le "
                "problème persiste.",
            )
    ticket.save()
    record(
        "platform.ticket_updated",
        ticket,
        actor=staff,
        actor_label=staff_label(staff),
        request=request,
        before=before,
        after={k: str(v.pk if hasattr(v, "pk") else v) for k, v in data.items()},
    )
    return ticket


def _tell_requester(ticket: SupportTicket, title: str, body: str) -> None:
    from apps.notifications.models import Notification
    from apps.notifications.services import notify

    if ticket.created_by is None or not ticket.created_by.is_active:
        return
    with tenant_context(ticket.company_id):
        notify(
            [ticket.created_by],
            Notification.Kind.SUPPORT,
            title,
            body[:500],
            f"/app/assistance?ticket={ticket.id}",
            email=True,
        )
