"""FeexPay client (PQR-017, ADR-0022): Mobile Money collection in Côte d'Ivoire.

Server to server only: the private key never reaches the browser. The API is the same in the
sandbox (``https://sandbox-api.feexpay.me``) and in production (``https://api-v2.feexpay.me``);
only ``FEEXPAY_API_URL`` and the keys change.

- ``request_to_pay`` asks the payer's operator for the amount (POST, with an Idempotency-Key so a
  retried request never charges twice). Wave and Orange answer with a ``payment_url`` to open;
  MTN and Moov ask the payer to confirm on the phone.
- ``status`` reads a transaction (the safety net when a webhook is late or lost).
- ``verify_webhook`` checks the HMAC-SHA256 signature of ``{timestamp}.{delivery_id}.{raw_body}``
  (header ``x-feexpay-signature: v1=<hex>[,v1=<hex>]``) and refuses deliveries older than 5 min.
"""

import hashlib
import hmac
import json
import re
import time
import urllib.error
import urllib.request
from dataclasses import dataclass
from typing import Any

from django.conf import settings

from common.exceptions import DomainError

#: PointQR payment method → FeexPay channel for Côte d'Ivoire.
CHANNELS = {
    "wave": "wave_ci",
    "orange_money": "orange_ci",
    "mtn_momo": "mtn_ci",
}
#: FeexPay final statuses → PointQR callback statuses.
STATUSES = {"SUCCESSFUL": "paid", "FAILED": "failed"}

TIMEOUT_SECONDS = 20
WEBHOOK_TOLERANCE_SECONDS = 300
MIN_AMOUNT, MAX_AMOUNT = 100, 2_000_000

TIMESTAMP_HEADER = "HTTP_X_FEEXPAY_TIMESTAMP"
DELIVERY_HEADER = "HTTP_X_FEEXPAY_DELIVERY_ID"
EVENT_HEADER = "HTTP_X_FEEXPAY_EVENT"
SIGNATURE_HEADER = "HTTP_X_FEEXPAY_SIGNATURE"


@dataclass(frozen=True, slots=True)
class Transaction:
    reference: str
    status: str  # PENDING, SUCCESSFUL or FAILED
    payment_url: str | None = None
    reason: str = ""


def normalize_phone(raw: str) -> str:
    """« 07 00 00 00 00 », « +225 0700000000 » → « 2250700000000 » (Côte d'Ivoire, 10 digits)."""
    digits = re.sub(r"\D", "", raw or "")
    if len(digits) == 13 and digits.startswith("225"):
        digits = digits[3:]
    if len(digits) != 10:
        raise DomainError(
            "Numéro Mobile Money invalide : 10 chiffres, par exemple 07 00 00 00 00.",
            code="invalid_phone",
        )
    return f"225{digits}"


def _provider_error(detail: str = "") -> DomainError:
    # 502: the request transaction is rolled back, so no half-started payment stays recorded.
    message = "Le service de paiement est indisponible, réessayez dans quelques minutes."
    return DomainError(f"{message} {detail}".strip(), code="provider_error", status_code=502)


def _call(method: str, path: str, body: dict[str, Any] | None = None, **headers: str) -> Any:
    url = settings.FEEXPAY_API_URL.rstrip("/") + path
    data = json.dumps(body).encode() if body is not None else None
    request = urllib.request.Request(url, data=data, method=method)  # noqa: S310 (https URL)
    request.add_header("Authorization", f"Bearer {settings.FEEXPAY_API_KEY}")
    request.add_header("Content-Type", "application/json")
    request.add_header("Accept", "application/json")
    for name, value in headers.items():
        request.add_header(name, value)
    try:
        with urllib.request.urlopen(request, timeout=TIMEOUT_SECONDS) as response:  # noqa: S310
            return json.loads(response.read() or b"{}")
    except urllib.error.HTTPError as exc:
        try:
            problem = json.loads(exc.read() or b"{}")
        except ValueError:
            problem = {}
        message = problem.get("message")
        if isinstance(message, list):
            message = " ".join(str(m) for m in message)
        detail = f"{exc.code} {problem.get('code') or message or ''}".strip()
        raise _provider_error(f"({detail})") from exc
    except (urllib.error.URLError, TimeoutError, ValueError) as exc:
        raise _provider_error() from exc


def _transaction(data: dict[str, Any]) -> Transaction:
    return Transaction(
        reference=str(data.get("reference", "")),
        status=str(data.get("status", "PENDING")).upper(),
        payment_url=data.get("payment_url") or None,
        reason=str(data.get("reason") or ""),
    )


def request_to_pay(
    *,
    method: str,
    amount: int,
    phone: str,
    reference: str,
    idempotency_key: str,
    return_url: str,
) -> Transaction:
    channel = CHANNELS.get(method)
    if channel is None:
        raise DomainError("Moyen de paiement non pris en charge.", code="unsupported_method")
    if not MIN_AMOUNT <= amount <= MAX_AMOUNT:
        raise DomainError(
            "Montant hors des limites Mobile Money (100 à 2 000 000 F) : payez par virement.",
            code="amount_out_of_range",
        )
    body: dict[str, Any] = {
        "shop": settings.FEEXPAY_SHOP_ID,
        "amount": amount,
        "phoneNumber": phone,
        "description": f"PointQR {reference}",  # 40 characters at most, no special characters
        "callback_info": reference,  # sent back as is in the webhook
    }
    if method in ("wave", "orange_money"):
        body |= {"return_url": return_url, "cancel_url": return_url}
    data = _call(
        "POST",
        f"/api/transactions/public/requesttopay/{channel}",
        body,
        **{"Idempotency-Key": idempotency_key},
    )
    return _transaction(data)


def status(reference: str) -> Transaction:
    return _transaction(_call("GET", f"/api/transactions/public/single/status/{reference}"))


def signature(secret: str, timestamp: str, delivery_id: str, body: bytes) -> str:
    message = f"{timestamp}.{delivery_id}.".encode() + body
    return hmac.new(secret.encode(), message, hashlib.sha256).hexdigest()


def verify_webhook(body: bytes, meta: dict[str, Any], *, now: float | None = None) -> None:
    secret = settings.FEEXPAY_WEBHOOK_SECRET
    timestamp = str(meta.get(TIMESTAMP_HEADER, ""))
    delivery_id = str(meta.get(DELIVERY_HEADER, ""))
    header = str(meta.get(SIGNATURE_HEADER, ""))
    invalid = DomainError("Signature invalide.", code="invalid_signature", status_code=403)
    if not (secret and timestamp and delivery_id and header):
        raise invalid
    try:
        age = abs((now if now is not None else time.time()) - int(timestamp))
    except ValueError as exc:
        raise invalid from exc
    if age > WEBHOOK_TOLERANCE_SECONDS:
        raise invalid
    expected = signature(secret, timestamp, delivery_id, body)
    candidates = [part.strip() for part in header.split(",")]
    if not any(
        part.startswith("v1=") and hmac.compare_digest(part[3:], expected) for part in candidates
    ):
        raise invalid
