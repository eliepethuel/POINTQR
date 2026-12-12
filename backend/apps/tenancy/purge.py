"""Deleting a company and all its data from the PointQR console (super-administrator only).

Deletion is final, so it is guarded: the company must be suspended (or never activated, or
archived) first, the operator types its code and gives a reason. Paid orders and invoices are
kept, detached from the company: invoices carry the client as it was on their date, and the
accounting rules ask to keep them for 10 years.

Table and column names in the SQL below come from the models' metadata, never from a request;
the only values (company id) are passed as parameters.

Everything else that belongs to the company is found by following the foreign keys of the
models, the way a cascade would, so a table added later is deleted without changing this code.
Relations declared ``SET_NULL`` are emptied instead. Append-only tables (check-ins, audit log)
let these rows through only while ``app.company_purge`` holds the company id (migration
``tenancy.0010``).
"""

from contextlib import suppress
from typing import Any

from django.apps import apps
from django.db import connection, models, transaction

from apps.audit.services import record
from common.exceptions import DomainError

from . import lifecycle
from .context import tenant_context
from .models import Company

PURGE_SETTING = "app.company_purge"
DELETABLE = frozenset({Company.Status.PENDING, Company.Status.SUSPENDED, Company.Status.ARCHIVED})


def preview(company: Company) -> dict[str, Any]:
    """What a deletion would remove, and whether it is allowed now."""
    from apps.accounts.models import User
    from apps.attendance.models import CheckIn
    from apps.billing.models import Invoice
    from apps.kiosks.models import Kiosk
    from apps.organization.models import Agent, Site

    with tenant_context(company.id):
        counts = {
            "accounts": User.objects.filter(company=company).count(),
            "agents": Agent.objects.count(),
            "sites": Site.objects.count(),
            "kiosks": Kiosk.objects.count(),
            "checkins": CheckIn.objects.count(),
        }
    blocked = (
        ""
        if company.status in DELETABLE
        else "Suspendez d'abord l'entreprise : une entreprise active ne peut pas être supprimée."
    )
    return {
        **counts,
        "invoices_kept": Invoice.objects.filter(company=company).count(),
        "deletable": not blocked,
        "blocked_reason": blocked,
    }


def delete_company(
    company: Company, *, actor: Any, confirm_code: str, reason: str, request: Any = None
) -> dict[str, Any]:
    if confirm_code.strip().upper() != company.code:
        raise DomainError(
            "Le code saisi ne correspond pas au code de l'entreprise.", code="confirmation_mismatch"
        )
    if len(reason.strip()) < 5:
        raise DomainError("Indiquez le motif de la suppression.", code="reason_required")
    if company.status not in DELETABLE:
        raise DomainError(
            "Suspendez d'abord l'entreprise : une entreprise active ne peut pas être supprimée.",
            code="company_active",
            status_code=409,
        )
    summary = preview(company)
    identity = {"legal_name": company.legal_name, "code": company.code, "id": str(company.id)}
    with transaction.atomic():
        files = _files(company)
        kept = _detach_accounting(company)
        with tenant_context(company.id), connection.cursor() as cursor:
            cursor.execute("SELECT set_config(%s, %s, true)", [PURGE_SETTING, str(company.id)])
            rows = _purge(cursor, company)
            # Checked now, not at commit: a dangling reference rolls the whole deletion back.
            cursor.execute("SET CONSTRAINTS ALL IMMEDIATE")
            cursor.execute("SET CONSTRAINTS ALL DEFERRED")  # Django's default, for what follows
            cursor.execute("SELECT set_config(%s, '', true)", [PURGE_SETTING])
        # The entry belongs to the platform log, whatever scope the caller runs in (API, script).
        with tenant_context(None, platform=True):
            record(
                "company.deleted",
                None,
                actor=actor,
                request=request,
                object_type="tenancy.company",
                object_id=identity["id"],
                before=identity,
                after={"reason": reason.strip(), "rows": rows, "invoices_kept": kept},
            )
        transaction.on_commit(lambda: _delete_files(files))
    # The data is gone: a cache that cannot be reached must not report a failure.
    with suppress(Exception):
        lifecycle.forget(company)
    return {**identity, **summary, "rows": rows, "invoices_kept": kept}


# --- steps -----------------------------------------------------------------------------------


def _detach_accounting(company: Company) -> int:
    """Paid orders and their invoices stay, without the company (``customer`` names it)."""
    from apps.billing.models import Invoice, Payment

    kept = Invoice.objects.filter(company=company).update(company=None)
    Payment.objects.filter(company=company, status=Payment.Status.PAID).update(company=None)
    return kept


def _relations() -> list[tuple[type[models.Model], Any, type[models.Model]]]:
    found: list[tuple[type[models.Model], Any, type[models.Model]]] = []
    for model in apps.get_models(include_auto_created=True):
        if model._meta.proxy or not model._meta.managed:
            continue
        for field in model._meta.concrete_fields:
            if field.is_relation and (field.many_to_one or field.one_to_one):
                parent: Any = field.related_model
                parent = parent._meta.concrete_model
                found.append((model, field, parent))
    return found


def _purge(cursor: Any, company: Company) -> int:
    """Marks the company and everything that depends on it, then deletes it all."""
    marked: dict[type[models.Model], str] = {}

    def table(model: type[models.Model]) -> str:
        if model not in marked:
            name = f"pq_purge_{len(marked)}"
            pk = model._meta.pk.column
            cursor.execute(
                f'CREATE TEMP TABLE "{name}" ON COMMIT DROP AS '  # noqa: S608
                f'SELECT "{pk}" AS pk FROM "{model._meta.db_table}" WITH NO DATA'
            )
            marked[model] = name
        return marked[model]

    def mark(model: type[models.Model], where: str, params: list[Any]) -> int:
        tmp = table(model)
        pk = model._meta.pk.column
        cursor.execute(
            f'INSERT INTO "{tmp}" SELECT t."{pk}" FROM "{model._meta.db_table}" t '  # noqa: S608
            f'WHERE {where} AND t."{pk}" NOT IN (SELECT pk FROM "{tmp}")',
            params,
        )
        return int(cursor.rowcount)

    def referencing(field: Any, parent: type[models.Model]) -> str:
        target = field.target_field.column
        return (
            f'SELECT p."{target}" FROM "{parent._meta.db_table}" p '  # noqa: S608
            f'WHERE p."{parent._meta.pk.column}" IN (SELECT pk FROM "{marked[parent]}")'
        )

    relations = _relations()
    cascading = [r for r in relations if r[1].remote_field.on_delete is not models.SET_NULL]
    nulling = [r for r in relations if r[1].remote_field.on_delete is models.SET_NULL]

    mark(Company, 't."id" = %s', [company.id])
    changed = True
    while changed:
        changed = False
        for child, field, parent in cascading:
            if parent in marked and mark(
                child, f't."{field.column}" IN ({referencing(field, parent)})', []
            ):
                changed = True

    for child, field, parent in nulling:
        if parent not in marked:
            continue
        # Rows deleted anyway are left alone (an append-only table refuses the update).
        kept = (
            f'AND "{child._meta.pk.column}" NOT IN (SELECT pk FROM "{marked[child]}")'  # noqa: S608
            if child in marked
            else ""
        )
        cursor.execute(
            f'UPDATE "{child._meta.db_table}" SET "{field.column}" = NULL '  # noqa: S608
            f'WHERE "{field.column}" IN ({referencing(field, parent)}) {kept}'
        )

    total = 0
    for model, tmp in marked.items():
        pk = model._meta.pk.column
        cursor.execute(
            f'DELETE FROM "{model._meta.db_table}" WHERE "{pk}" IN (SELECT pk FROM "{tmp}")'  # noqa: S608
        )
        total += int(cursor.rowcount)
    # Dropped now, not at commit: another deletion may follow in the same transaction.
    for tmp in marked.values():
        cursor.execute(f'DROP TABLE "{tmp}"')
    return total


def _files(company: Company) -> list[tuple[Any, str]]:
    """Stored files (logo, attachments, reports) to remove once the deletion is committed."""
    found: list[tuple[Any, str]] = []
    with tenant_context(company.id):
        for model in apps.get_models():
            fields = [f for f in model._meta.concrete_fields if isinstance(f, models.FileField)]
            if not fields:
                continue
            qs: models.QuerySet[Any]
            if model is Company:
                qs = Company.objects.filter(id=company.id)
            elif any(f.name == "company" for f in model._meta.concrete_fields):
                qs = model._base_manager.filter(company_id=company.id)
            else:
                continue
            for field in fields:
                found += [(field.storage, n) for n in qs.values_list(field.attname, flat=True) if n]
    return found


def _delete_files(files: list[tuple[Any, str]]) -> None:
    for storage, name in files:
        with suppress(Exception):  # a missing file must not undo a committed deletion
            storage.delete(name)
