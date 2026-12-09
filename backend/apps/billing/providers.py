"""Mobile Money providers (EF-61, ADR-0021). The aggregator is still to be chosen (§15.4).

- ``""`` (default): transfer only, activated by the Finance team.
- ``"sandbox"``: local simulation, refused outside DEBUG; the client page offers a button that
  completes the payment.
- ``"webhook"``: an aggregator redirects to ``PAYMENT_CHECKOUT_URL`` and calls back
  ``/api/v1/billing/webhook/`` with a JSON body signed by HMAC-SHA256 of the raw body
  (header ``X-PointQR-Signature``, hex) using ``PAYMENT_WEBHOOK_SECRET``:
  ``{"reference": "PQR-…", "status": "paid" | "failed", "provider_reference": "…"}``.
  An adapter for the chosen aggregator only has to translate its own callback to this form
  (PQR-017).
"""

import hashlib
import hmac
import json
from dataclasses import dataclass
from typing import Any
from urllib.parse import urlencode

from django.conf import settings

from common.exceptions import DomainError

from .models import Payment

SIGNATURE_HEADER = "HTTP_X_POINTQR_SIGNATURE"


@dataclass(frozen=True, slots=True)
class Callback:
    reference: str
    status: str
    provider_reference: str


def checkout_url(payment: Payment) -> str | None:
    """Where the client pays a Mobile Money order; None for a transfer."""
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
                "return_url": f"{settings.FRONTEND_URL}/app/abonnement?paiement={payment.reference}",
            }
        )
        return f"{settings.PAYMENT_CHECKOUT_URL}?{query}"
    return None


def sign(body: bytes) -> str:
    return hmac.new(settings.PAYMENT_WEBHOOK_SECRET.encode(), body, hashlib.sha256).hexdigest()


def parse_callback(body: bytes, meta: dict[str, Any]) -> Callback:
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
        raise DomainError("Notification illisible.", code="invalid_callback") from exc


def sandbox_enabled() -> bool:
    return settings.PAYMENT_PROVIDER == "sandbox" and bool(settings.DEBUG)
