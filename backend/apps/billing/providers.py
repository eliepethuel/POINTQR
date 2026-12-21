"""Mobile Money providers (EF-61, ADR-0021, ADR-0022).

- ``""`` (default): transfer only, activated by the Finance team.
- ``"sandbox"``: local simulation, refused outside DEBUG; the client page offers a button that
  completes the payment.
- ``"webhook"``: a generic aggregator redirects to ``PAYMENT_CHECKOUT_URL`` and calls back
  ``/api/v1/billing/webhook/`` with a JSON body signed by HMAC-SHA256 of the raw body
  (header ``X-PointQR-Signature``, hex) using ``PAYMENT_WEBHOOK_SECRET``:
  ``{"reference": "PQR-…", "status": "paid" | "failed", "provider_reference": "…"}``.
- ``"feexpay"``: FeexPay (PQR-017, see ``feexpay``). The order asks the payer's operator for the
  amount; Wave and Orange answer with a page to open, MTN asks for a confirmation on the phone.
  The final state comes from the signed webhook, from the client's return on the page, or from
  the periodic check (``tasks.check_pending_payments``) when a webhook is late or lost.
- ``"jeko"``: Jèko (ADR-0025, see ``jeko``), the provider in production. Same flow: Wave, Orange
  and Djamo open the operator's page, MTN and Moov ask for a confirmation on the phone. Jèko only
  notifies successes, and its notification carries no timestamp: the state is read back from the
  API before anything is activated.
"""

import hashlib
import hmac
import json
from dataclasses import dataclass
from typing import Any
from urllib.parse import urlencode

from django.conf import settings

from apps.tenancy.context import tenant_context
from common.exceptions import DomainError

from . import feexpay, jeko, services
from .models import Payment, WebhookEvent

SIGNATURE_HEADER = "HTTP_X_POINTQR_SIGNATURE"
#: Providers PointQR talks to directly (order, status read back, periodic check).
ONLINE_PROVIDERS = frozenset({"feexpay", "jeko"})
#: Orders whose money may still arrive.
UNSETTLED = (Payment.Status.PENDING, Payment.Status.CANCELLED)


@dataclass(frozen=True, slots=True)
class Callback:
    """A provider notification, translated: ``status`` is paid, failed or ignored."""

    reference: str
    status: str
    provider_reference: str


@dataclass(frozen=True, slots=True)
class Checkout:
    """What the client does next: open ``url``, or confirm on the phone, or nothing (transfer)."""

    url: str | None = None
    confirm_on_phone: bool = False


def _return_url(payment: Payment) -> str:
    return f"{settings.FRONTEND_URL}/app/abonnement?paiement={payment.reference}"


def checkout_url(payment: Payment) -> str | None:
    """Where the client pays a Mobile Money order with the sandbox or a generic aggregator."""
    if payment.method == Payment.Method.TRANSFER:
        return None
    if settings.PAYMENT_PROVIDER == "sandbox":
        return f"{settings.FRONTEND_URL}/app/abonnement?paiement={payment.reference}&simulation=1"
    if settings.PAYMENT_PROVIDER == "webhook" and settings.PAYMENT_CHECKOUT_URL:
        query = urlencode(
            {
                "reference": payment.reference,
                "amount": payment.amount_ttc,
                "currency": "XOF",
                "method": payment.method,
                "return_url": _return_url(payment),
            }
        )
        return f"{settings.PAYMENT_CHECKOUT_URL}?{query}"
    return None


def start(payment: Payment, *, phone: str = "") -> Checkout:
    """Start the payment of a new order with the configured provider."""
    if payment.method == Payment.Method.TRANSFER:
        return Checkout()
    if settings.PAYMENT_PROVIDER == "jeko":
        return _start_jeko(payment, phone)
    if settings.PAYMENT_PROVIDER != "feexpay":
        return Checkout(url=checkout_url(payment))
    tx = feexpay.request_to_pay(
        method=payment.method,
        amount=payment.amount_ttc,
        phone=feexpay.normalize_phone(phone),
        reference=payment.reference,
        idempotency_key=str(payment.id),
        return_url=_return_url(payment),
    )
    payment.provider_reference = tx.reference
    payment.save(update_fields=["provider_reference"])
    settle(payment, feexpay.STATUSES.get(tx.status, "pending"), tx.reference)
    if tx.status == "FAILED":
        # 4xx: the failed payment stays recorded, the client sees why and may try again.
        raise DomainError(
            f"Paiement refusé par l'opérateur ({tx.reason or 'motif non précisé'}) : "
            "vérifiez le numéro et le solde, puis recommencez.",
            code="payment_refused",
        )
    if tx.status == "SUCCESSFUL":
        return Checkout()
    return Checkout(url=tx.payment_url, confirm_on_phone=tx.payment_url is None)


def _start_jeko(payment: Payment, phone: str) -> Checkout:
    try:
        request = jeko.request_payment(
            method=payment.method,
            amount=payment.amount_ttc,
            phone=phone,
            reference=payment.reference,
            return_url=_return_url(payment),
        )
    except jeko.NoAnswer as exc:
        # 4xx: the order stays recorded, so the notification of a payment finds it.
        raise DomainError(
            f"L'opérateur n'a pas répondu à temps. La commande {payment.reference} reste en "
            "attente : si une demande de paiement arrive sur votre téléphone, validez-la et la "
            "commande s'activera. Sinon, annulez cette commande et recommencez.",
            code="payment_unconfirmed",
            status_code=409,
        ) from exc
    if request.id:
        payment.provider_reference = request.id
        payment.save(update_fields=["provider_reference"])
    settle(payment, jeko.STATUSES.get(request.status, "pending"), request.id)
    if request.status == "error":
        # 4xx: the failed payment stays recorded, the client sees why and may try again.
        raise DomainError(
            f"Paiement refusé ({request.reason or 'motif non précisé'}) : "
            "vérifiez le numéro et le solde, puis recommencez.",
            code="payment_refused",
        )
    if request.status == "success":
        return Checkout()
    if settings.JEKO_DIRECT and payment.method in jeko.PHONE_CONFIRMED:
        return Checkout(confirm_on_phone=True)
    return Checkout(url=request.redirect_url, confirm_on_phone=request.redirect_url is None)


def settle(payment: Payment, status: str, provider_reference: str = "") -> Payment:
    """Apply a final state reported by the provider; repeated or late reports change nothing."""
    with tenant_context(payment.company_id):
        if status == "paid":
            services.mark_paid(payment, provider_reference=provider_reference, collected=True)
        elif status == "failed":
            services.fail(payment, provider_reference=provider_reference)
    payment.refresh_from_db()
    return payment


def _adopt_reference(payment: Payment) -> str:
    """The provider's reference of an order it never answered (``jeko.NoAnswer``), taken from a
    signed notification received before the order was recorded."""
    event = (
        WebhookEvent.objects.filter(
            outcome=WebhookEvent.Outcome.UNKNOWN,
            detail=payment.reference,
            received_at__gte=payment.created_at,
        )
        .exclude(reference="")
        .first()
    )
    if event is None:
        return ""
    payment.provider_reference = event.reference
    payment.save(update_fields=["provider_reference"])
    return event.reference


def refresh(payment: Payment) -> Payment:
    """Ask the provider where an order stands (client's return, periodic check, cancellation).

    A cancelled order is checked too: the payer may still have confirmed it on the phone.
    """
    if (
        settings.PAYMENT_PROVIDER not in ONLINE_PROVIDERS
        or payment.status not in UNSETTLED
        or payment.method == Payment.Method.TRANSFER
        or not (payment.provider_reference or _adopt_reference(payment))
    ):
        return payment
    if settings.PAYMENT_PROVIDER == "jeko":
        request = jeko.status(payment.provider_reference)
        status = jeko.STATUSES.get(request.status, "pending")
        return settle(payment, status, payment.provider_reference)
    tx = feexpay.status(payment.provider_reference)
    return settle(payment, feexpay.STATUSES.get(tx.status, "pending"), tx.reference)


def sign(body: bytes) -> str:
    return hmac.new(settings.PAYMENT_WEBHOOK_SECRET.encode(), body, hashlib.sha256).hexdigest()


def _unreadable(exc: Exception) -> DomainError:
    error = DomainError("Notification illisible.", code="invalid_callback")
    error.__cause__ = exc
    return error


def _feexpay_callback(body: bytes, meta: dict[str, Any]) -> Callback:
    feexpay.verify_webhook(body, meta)
    event = str(meta.get(feexpay.EVENT_HEADER, ""))
    try:
        data = json.loads(body)
        provider_reference = str(data["reference"])
        status = feexpay.STATUSES.get(str(data.get("status", "")).upper(), "ignored")
    except (ValueError, KeyError, TypeError) as exc:
        raise _unreadable(exc) from exc
    if event and not event.startswith("transaction."):
        status = "ignored"  # payouts and other events: nothing to do for PointQR
    return Callback(str(data.get("callback_info") or ""), status, provider_reference)


def _jeko_callback(body: bytes, meta: dict[str, Any]) -> Callback:
    jeko.verify_webhook(body, meta)
    event = str(meta.get(jeko.EVENT_HEADER, ""))
    try:
        data = json.loads(body)
        details = data.get("transactionDetails") or {}
        request_id = str(details.get("id") or "")
        reference = str(details.get("reference") or "")
        kind = str(data.get("transactionType") or "payment")
    except (ValueError, AttributeError, TypeError) as exc:
        raise _unreadable(exc) from exc
    if (event and event != jeko.PAYMENT_EVENT) or kind != "payment" or not request_id:
        # Transfers, escrow and account events: nothing to do for PointQR.
        return Callback(reference, "ignored", request_id)
    # The notification has no timestamp, so a replayed one must not be trusted as is: the
    # payment request's state is read back from Jèko.
    current = jeko.status(request_id)
    return Callback(reference, jeko.STATUSES.get(current.status, "ignored"), request_id)


def parse_callback(body: bytes, meta: dict[str, Any]) -> Callback:
    if settings.PAYMENT_PROVIDER == "jeko" and settings.JEKO_WEBHOOK_SECRET:
        return _jeko_callback(body, meta)
    if settings.PAYMENT_PROVIDER == "feexpay" and settings.FEEXPAY_WEBHOOK_SECRET:
        return _feexpay_callback(body, meta)
    if settings.PAYMENT_PROVIDER != "webhook" or not settings.PAYMENT_WEBHOOK_SECRET:
        raise DomainError(
            "Aucun prestataire de paiement configuré.", code="provider_unavailable", status_code=404
        )
    signature = str(meta.get(SIGNATURE_HEADER, ""))
    if not hmac.compare_digest(sign(body), signature):
        raise DomainError("Signature invalide.", code="invalid_signature", status_code=403)
    try:
        data = json.loads(body)
        return Callback(
            str(data["reference"]), str(data["status"]), str(data.get("provider_reference", ""))
        )
    except (ValueError, KeyError) as exc:
        raise _unreadable(exc) from exc


def find(callback: Callback) -> Payment | None:
    """The payment a notification is about: our reference first, else the provider's."""
    if callback.reference:
        payment = Payment.objects.filter(reference=callback.reference).first()
        if payment is not None:
            return payment
    if callback.provider_reference:
        return Payment.objects.filter(provider_reference=callback.provider_reference).first()
    return None


def sandbox_enabled() -> bool:
    return settings.PAYMENT_PROVIDER == "sandbox" and bool(settings.DEBUG)
