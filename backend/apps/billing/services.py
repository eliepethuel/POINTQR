"""Orders, payments, invoices (EF-61 to EF-63, RG-27, RG-28, RG-31, ADR-0021).

1. ``quote`` prices an order: an offer for some months (annual = 10 monthly payments, the
   price of the catalogue), or extra sites at 5 000 FCFA HT per site and month. The pioneer
   discount applies during the first year. VAT is added (RG-31).
2. ``place_order`` records a pending payment: by transfer (activated by the Finance team) or
   through the Mobile Money provider (activated by its signed callback).
3. ``mark_paid`` applies it at once (RG-28): new subscription period or add-on, then issues the
   invoice with the next legal number of the year.
"""

import secrets
from dataclasses import dataclass
from datetime import date, timedelta
from decimal import ROUND_HALF_UP, Decimal
from typing import Any

from dateutil.relativedelta import relativedelta
from django.conf import settings
from django.db import transaction
from django.utils import timezone

from apps.tenancy import lifecycle
from apps.tenancy.models import Company, Offer, Subscription
from common.exceptions import DomainError

from . import school_year
from .models import AddOn, Invoice, InvoiceSequence, Payment


@dataclass(frozen=True, slots=True)
class Quote:
    kind: str
    label: str
    offer: Offer | None
    billing: str
    months: int
    quantity: int
    amount_ht: int
    discount: int
    vat_rate: Decimal
    vat: int
    amount_ttc: int
    promo: Any = None


#: Up to the next offer: 250 agents separate Business Plus from Enterprise.
MAX_EXTRA_AGENTS = 250


def _round(value: Decimal) -> int:
    return int(value.quantize(Decimal("1"), rounding=ROUND_HALF_UP))


def _pioneer(company: Company) -> bool:
    """−30 % during the first year of the 10 first clients (§11.5): flag set by the team."""
    sub = lifecycle.current_subscription(company)
    if sub is None or not sub.pioneer_discount:
        return False
    first = (
        Payment.objects.filter(company=company, status=Payment.Status.PAID)
        .order_by("paid_at")
        .values_list("paid_at", flat=True)
        .first()
    )
    return first is None or timezone.now() - first < timedelta(days=365)


def quote(
    company: Company,
    *,
    kind: str,
    offer: Offer | None = None,
    billing: str = Subscription.Billing.MONTHLY,
    months: int = 1,
    quantity: int = 1,
    promo_code: str = "",
) -> Quote:
    promo = valid_promo(promo_code, offer) if promo_code else None
    if kind == Payment.Kind.SUBSCRIPTION:
        if offer is None or not offer.is_active:
            raise DomainError("Choisissez une offre du catalogue.", code="offer_required")
        if offer.is_free or offer.on_quote:
            raise DomainError(
                "Cette offre ne se paie pas en ligne : contactez l'équipe PointQR.",
                code="offer_not_payable",
            )
        if offer.range == Offer.Range.EDUCATION:
            # September → August; during the year, the teaching months left (school_year.py).
            year = school_year.period_from(subscription_start(company, offer))
            billing, months = Subscription.Billing.SCHOOL_YEAR, year.calendar_months
            base = school_year.price(offer.annual_price or 0, year)
        elif billing == Subscription.Billing.ANNUAL:
            months, base = 12, offer.annual_price or 0
        else:
            billing = Subscription.Billing.MONTHLY
            if not 1 <= months <= 12:
                raise DomainError("De 1 à 12 mois.", code="invalid_months")
            base = (offer.monthly_price or 0) * months
        if not base:
            raise DomainError(
                "Cette offre n'a pas de prix pour cette périodicité.", code="no_price"
            )
        label = f"Abonnement {offer.name} — {months} mois"
        if billing == Subscription.Billing.SCHOOL_YEAR:
            label = f"Abonnement {offer.name} — année scolaire {year.label}"
            if not year.full:
                label += f" ({year.teaching_months} mois de cours sur 10)"
    elif kind == Payment.Kind.EXTRA_SITE:
        if not 1 <= quantity <= 20 or not 1 <= months <= 12:
            raise DomainError("De 1 à 20 sites, pour 1 à 12 mois.", code="invalid_quantity")
        offer, billing = None, Subscription.Billing.MONTHLY
        base = settings.EXTRA_SITE_MONTHLY_PRICE * quantity * months
        label = f"{quantity} site(s) supplémentaire(s) — {months} mois"
    elif kind == Payment.Kind.EXTRA_AGENT:
        # A few agents above the offer: no doubling of the bill for one more employee.
        if not 1 <= quantity <= MAX_EXTRA_AGENTS or not 1 <= months <= 12:
            raise DomainError(
                f"De 1 à {MAX_EXTRA_AGENTS} agents, pour 1 à 12 mois.", code="invalid_quantity"
            )
        offer, billing = None, Subscription.Billing.MONTHLY
        base = settings.EXTRA_AGENT_MONTHLY_PRICE * quantity * months
        label = f"{quantity} agent(s) supplémentaire(s) — {months} mois"
    else:
        raise DomainError("Commande inconnue.", code="invalid_kind")

    amount = Decimal(base)
    discount = (
        _round(amount * settings.PIONEER_DISCOUNT_PERCENT / 100)
        if kind == Payment.Kind.SUBSCRIPTION and _pioneer(company)
        else 0
    )
    if promo is not None and kind == Payment.Kind.SUBSCRIPTION:
        # The best of the two discounts, never both.
        discount = max(discount, _round(amount * promo.percent / 100))
    elif promo is not None:
        promo = None  # codes apply to subscriptions only
    ht = int(amount) - discount
    rate = Decimal(str(settings.VAT_RATE))
    vat = _round(Decimal(ht) * rate / 100)
    return Quote(
        kind,
        label,
        offer,
        billing,
        months,
        quantity,
        int(amount),
        discount,
        rate,
        vat,
        ht + vat,
        promo,
    )


def valid_promo(code: str, offer: Offer | None) -> Any:
    """The promo code if it can be used now on this offer; otherwise a clear refusal."""
    from .models import PromoCode

    promo = PromoCode.objects.filter(code__iexact=code.strip(), is_active=True).first()
    today = timezone.localdate()
    if (
        promo is None
        or (promo.valid_from and today < promo.valid_from)
        or (promo.valid_until and today > promo.valid_until)
        or (promo.max_uses is not None and promo.uses >= promo.max_uses)
    ):
        raise DomainError("Ce code promotionnel n'est pas valable.", code="invalid_promo")
    if promo.offers and (offer is None or offer.code not in promo.offers):
        raise DomainError(
            "Ce code promotionnel ne s'applique pas à cette offre.", code="promo_not_for_offer"
        )
    return promo


def _reference() -> str:
    for _ in range(20):
        ref = f"PQR-{timezone.localdate():%y%m}-{secrets.token_hex(3).upper()}"
        if not Payment.objects.filter(reference=ref).exists():
            return ref
    raise DomainError("Réessayez dans un instant.", code="reference_unavailable", status_code=503)


def place_order(company: Company, q: Quote, *, method: str, author: Any) -> Payment:
    if q.kind == Payment.Kind.SUBSCRIPTION and q.offer is not None:
        # RG-27: no payment for an offer the company cannot use yet.
        excess = lifecycle.excess_over(company, q.offer)
        if excess:
            detail = ", ".join(lifecycle.RESOURCES[r] for r in excess)
            raise DomainError(
                f"L'usage dépasse les limites de l'offre {q.offer.name} ({detail}) : "
                "désactivez d'abord les éléments en trop.",
                code="usage_exceeds_offer",
                status_code=409,
            )
    if method != Payment.Method.TRANSFER and not settings.PAYMENT_PROVIDER:
        raise DomainError(
            "Le paiement Mobile Money n'est pas encore ouvert : payez par virement.",
            code="provider_unavailable",
        )
    return Payment.objects.create(
        company=company,
        reference=_reference(),
        kind=q.kind,
        offer=q.offer,
        billing=q.billing,
        months=q.months,
        quantity=q.quantity,
        amount_ht=q.amount_ht,
        discount=q.discount,
        vat_rate=q.vat_rate,
        vat=q.vat,
        amount_ttc=q.amount_ttc,
        method=method,
        created_by=author if getattr(author, "is_authenticated", False) else None,
        promo_code=q.promo,
    )


def _next_number(year: int) -> str:
    seq, _ = InvoiceSequence.objects.select_for_update().get_or_create(year=year)
    seq.last += 1
    seq.save(update_fields=["last"])
    return f"PQR-{year}-{seq.last:05d}"


def subscription_start(company: Company, offer: Offer | None) -> date:
    """From today, or right after the current period when renewing the same offer."""
    today = timezone.localdate()
    current = lifecycle.current_subscription(company)
    if (
        offer is not None
        and current is not None
        and current.offer_id == offer.id
        and current.end_date
        and current.end_date >= today
    ):
        return current.end_date + timedelta(days=1)
    return today


def _period(payment: Payment, company: Company) -> tuple[date, date]:
    if payment.kind != Payment.Kind.SUBSCRIPTION:
        start = timezone.localdate()
    else:
        start = subscription_start(company, payment.offer)
        if payment.billing == Subscription.Billing.SCHOOL_YEAR:
            return start, school_year.period_from(start).end
    end = start + relativedelta(months=payment.months) - timedelta(days=1)
    return start, end


def _locked(payment: Payment) -> Payment:
    """The payment as it is now, its row locked until the end of the transaction."""
    # Lock the payment row alone (no lock through the nullable offer join), then read it.
    list(Payment.objects.select_for_update(of=("self",)).filter(id=payment.id).values_list("id"))
    return Payment.objects.select_related("company", "offer").get(id=payment.id)


def _label(payment: Payment) -> str:
    if payment.offer is not None:
        return f"Abonnement {payment.offer.name}"
    what = "agent" if payment.kind == Payment.Kind.EXTRA_AGENT else "site"
    return f"{payment.quantity} {what}(s) supplémentaire(s)"


@transaction.atomic
def mark_paid(
    payment: Payment, *, by: Any = None, provider_reference: str = "", collected: bool = False
) -> Invoice:
    """Applies a payment. ``collected``: the provider confirms the money was taken, so the order
    is honoured even if it was cancelled or reported failed in the meantime."""
    payment = _locked(payment)
    if payment.status == Payment.Status.PAID:
        return payment.invoice  # idempotent: a repeated callback changes nothing
    if payment.status != Payment.Status.PENDING and not collected:
        raise DomainError("Ce paiement n'est plus en attente.", code="not_pending", status_code=409)
    if payment.promo_code_id:
        from django.db.models import F

        from .models import PromoCode

        PromoCode.objects.filter(id=payment.promo_code_id).update(uses=F("uses") + 1)
    company = payment.company
    if company is None:  # only paid orders outlive a deleted company
        raise DomainError(
            "Cette entreprise a été supprimée.", code="company_deleted", status_code=409
        )
    start, end = _period(payment, company)
    if payment.kind == Payment.Kind.SUBSCRIPTION and payment.offer is not None:
        current = lifecycle.current_subscription(company)
        lifecycle.assign_offer(  # RG-28: effective at once
            company,
            payment.offer,
            author=by,
            billing=payment.billing,
            start_date=start,
            end_date=end,
            pioneer_discount=bool(current and current.pioneer_discount),
            paid=True,
        )
    else:
        AddOn.objects.create(
            company=company,
            kind=(
                AddOn.Kind.EXTRA_AGENT
                if payment.kind == Payment.Kind.EXTRA_AGENT
                else AddOn.Kind.EXTRA_SITE
            ),
            quantity=payment.quantity,
            start_date=start,
            end_date=end,
            payment=payment,
        )
        lifecycle.forget(company)
    payment.status = Payment.Status.PAID
    payment.paid_at = timezone.now()
    payment.provider_reference = provider_reference or payment.provider_reference
    payment.confirmed_by = by if getattr(by, "is_authenticated", False) else None
    payment.save()
    invoice = Invoice.objects.create(
        company=company,
        payment=payment,
        number=_next_number(timezone.localdate().year),
        period_start=start,
        period_end=end,
        label=_label(payment),
        customer={
            "legal_name": company.legal_name,
            "code": company.code,
            "contact": company.contact_name,
            "email": company.contact_email,
            "phone": company.contact_phone,
            "country": company.country,
        },
        amount_ht=payment.amount_ht,
        discount=payment.discount,
        vat_rate=payment.vat_rate,
        vat=payment.vat,
        amount_ttc=payment.amount_ttc,
    )
    record_paid(payment, invoice)
    return invoice


def record_paid(payment: Payment, invoice: Invoice) -> None:
    """Audit line in the client's log, notice to the administrators, receipt by e-mail."""
    from apps.audit.services import record
    from apps.notifications.models import Notification
    from apps.notifications.services import administrators, notify
    from apps.tenancy.context import tenant_context

    with tenant_context(payment.company_id):
        record(
            "billing.payment_received",
            payment.company,
            actor=None,
            actor_label="PointQR",
            after={
                "reference": payment.reference,
                "invoice": invoice.number,
                "amount_ttc": payment.amount_ttc,
            },
        )
        notify(
            administrators(),
            Notification.Kind.SUBSCRIPTION,
            f"Paiement reçu — facture {invoice.number}",
            f"{invoice.label} : {payment.amount_ttc} FCFA TTC. La facture est disponible dans "
            "Abonnement.",
            "/app/abonnement",
            email=True,
        )


@transaction.atomic
def cancel(payment: Payment) -> Payment:
    payment = _locked(payment)  # a payment confirmed meanwhile is never overwritten
    if payment.status != Payment.Status.PENDING:
        raise DomainError("Ce paiement n'est plus en attente.", code="not_pending", status_code=409)
    payment.status = Payment.Status.CANCELLED
    payment.save(update_fields=["status"])
    return payment


@transaction.atomic
def fail(payment: Payment, *, provider_reference: str = "") -> Payment:
    payment = _locked(payment)
    if payment.status == Payment.Status.PENDING:
        payment.status = Payment.Status.FAILED
        payment.provider_reference = provider_reference or payment.provider_reference
        payment.save(update_fields=["status", "provider_reference"])
        _remind_failed(payment)
    return payment


def _remind_failed(payment: Payment) -> None:
    """Tells the company its payment did not go through (Control Center setting)."""
    from apps.control.services import platform_settings
    from apps.notifications.models import Notification
    from apps.notifications.services import notify
    from apps.tenancy.context import tenant_context

    if payment.company_id is None or not platform_settings().failed_payment_reminder:
        return
    from apps.accounts.models import Role, User

    with tenant_context(payment.company_id):
        owners = User.objects.filter(roles__contains=[Role.OWNER], is_active=True)
        notify(
            owners,
            Notification.Kind.SUBSCRIPTION,
            f"Paiement {payment.reference} non abouti",
            f"Le paiement de {payment.amount_ttc} FCFA n'a pas abouti. Vous pouvez réessayer "
            "depuis la page Abonnement, ou choisir un autre moyen de paiement.",
            "/app/abonnement",
            email=True,
        )


def extra_sites(company_id: Any, today: date) -> int:
    """Extra sites bought and valid on ``today`` (EF-63)."""
    return _bought(company_id, today, AddOn.Kind.EXTRA_SITE)


def extra_agents(company_id: Any, today: date) -> int:
    """Extra agents bought and valid on ``today``."""
    return _bought(company_id, today, AddOn.Kind.EXTRA_AGENT)


def _bought(company_id: Any, today: date, kind: str) -> int:
    return sum(
        AddOn.objects.filter(
            company_id=company_id, kind=kind, start_date__lte=today, end_date__gte=today
        ).values_list("quantity", flat=True)
    )
