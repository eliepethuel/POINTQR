"""Jèko client (ADR-0025): Mobile Money collection in Côte d'Ivoire through the Partner API.

Server to server only: the API key never reaches the browser. There is no sandbox at Jèko: the
same ``https://api.jeko.africa`` serves every call, and tests run against a dedicated store.

- ``request_payment`` creates a payment request for the payer's operator. In direct mode
  (``JEKO_DIRECT``, the default) Jèko talks to the operator at once: Wave, Orange and Djamo
  answer with the operator's page, MTN and Moov push a confirmation to the phone. Otherwise the
  payer is sent to Jèko's own page. Our reference is the request's reference: Jèko refuses a
  second request with the same one (409), so a retried call never charges twice.
- ``status`` reads a payment request: ``pending``, ``success`` or ``error``.
- ``verify_webhook`` checks ``Jeko-Signature``, the HMAC-SHA256 (hex) of the raw body. Jèko
  notifies successful transactions only and retries for about three seconds: failures and lost
  notifications are caught by the client's return and the periodic check.
"""

import hashlib
import hmac
import http.client
import json
import logging
import urllib.error
import urllib.request
from dataclasses import dataclass
from typing import Any

from django.conf import settings

from common.exceptions import DomainError

logger = logging.getLogger(__name__)

#: PointQR payment method → Jèko ``paymentMethod``.
METHODS = {
    "wave": "wave",
    "orange_money": "orange",
    "mtn_momo": "mtn",
    "moov_money": "moov",
    "djamo": "djamo",
}
#: Methods whose payer confirms on the phone in direct mode (USSD push, no page to open).
PHONE_CONFIRMED = frozenset({"mtn_momo", "moov_money"})
#: Jèko payment request statuses → PointQR callback statuses.
STATUSES = {"success": "paid", "error": "failed"}
#: Jèko's own words for a failure (``errorReason``).
REASONS = {"FAILED": "refusé par l'opérateur", "EXPIRED": "délai de confirmation dépassé"}

TIMEOUT_SECONDS = 20
MIN_AMOUNT, MAX_AMOUNT = 100, 2_000_000

EVENT_HEADER = "HTTP_JEKO_EVENT"
SIGNATURE_HEADER = "HTTP_JEKO_SIGNATURE"
PAYMENT_EVENT = "TRANSACTION_COMPLETED"


@dataclass(frozen=True, slots=True)
class PaymentRequest:
    id: str
    status: str  # pending, success or error
    redirect_url: str | None = None
    reason: str = ""


class JekoError(Exception):
    """An answer of the API other than 2xx: ``status`` and Jèko's error ``code``."""

    def __init__(self, status: int, code: str) -> None:
        super().__init__(f"{status} {code}".strip())
        self.status = status
        self.code = code


class NoAnswer(Exception):
    """The request was sent but its outcome is unknown: Jèko may have created the payment."""


def payer_phone(raw: str) -> str:
    """« 07 00 00 00 00 », « +225 0700000000 » → « +2250700000000 » (Côte d'Ivoire)."""
    digits = "".join(c for c in raw or "" if c.isdigit())
    if len(digits) == 13 and digits.startswith("225"):
        digits = digits[3:]
    if len(digits) != 10 or digits[:2] not in ("01", "05", "07"):
        raise DomainError(
            "Numéro Mobile Money invalide : 10 chiffres commençant par 01, 05 ou 07, "
            "par exemple 07 00 00 00 00.",
            code="invalid_phone",
        )
    return f"+225{digits}"


def provider_error(detail: str = "") -> DomainError:
    # 502: the request transaction is rolled back, so no half-started payment stays recorded.
    message = "Le service de paiement est indisponible, réessayez dans quelques minutes."
    return DomainError(f"{message} {detail}".strip(), code="provider_error", status_code=502)


def _call(method: str, path: str, body: dict[str, Any] | None = None) -> Any:
    url = settings.JEKO_API_URL.rstrip("/") + path
    data = json.dumps(body).encode() if body is not None else None
    request = urllib.request.Request(url, data=data, method=method)  # noqa: S310 (https URL)
    request.add_header("X-API-KEY", settings.JEKO_API_KEY)
    request.add_header("X-API-KEY-ID", settings.JEKO_API_KEY_ID)
    request.add_header("Content-Type", "application/json")
    request.add_header("Accept", "application/json")
    try:
        with urllib.request.urlopen(request, timeout=TIMEOUT_SECONDS) as response:  # noqa: S310
            return json.loads(response.read() or b"{}")
    except urllib.error.HTTPError as exc:
        try:
            problem = json.loads(exc.read() or b"{}")
        except ValueError:
            problem = {}
        code = problem.get("id") or problem.get("code") or problem.get("message") or ""
        raise JekoError(exc.code, str(code)) from exc
    except urllib.error.URLError as exc:  # never reached Jèko (DNS, connection refused…)
        raise provider_error() from exc
    except (OSError, http.client.HTTPException, ValueError) as exc:  # sent, no usable answer
        raise NoAnswer(str(exc)) from exc


def _payment_request(data: dict[str, Any]) -> PaymentRequest:
    reason = str(data.get("errorReason") or "")
    return PaymentRequest(
        id=str(data.get("id", "")),
        status=str(data.get("status") or "pending").lower(),
        redirect_url=data.get("redirectUrl") or None,
        reason=REASONS.get(reason, reason.lower()),
    )


def request_payment(
    *,
    method: str,
    amount: int,
    phone: str,
    reference: str,
    return_url: str,
) -> PaymentRequest:
    payment_method = METHODS.get(method)
    if payment_method is None:
        raise DomainError("Moyen de paiement non pris en charge.", code="unsupported_method")
    if not MIN_AMOUNT <= amount <= MAX_AMOUNT:
        raise DomainError(
            "Montant hors des limites Mobile Money (100 à 2 000 000 F) : payez par virement.",
            code="amount_out_of_range",
        )
    details: dict[str, Any] = {
        "paymentMethod": payment_method,
        "successUrl": return_url,
        "errorUrl": return_url,
    }
    if settings.JEKO_DIRECT:
        details |= {"forceProviderDirect": True, "payerPhone": payer_phone(phone)}
    body = {
        "storeId": settings.JEKO_STORE_ID,
        "amountCents": amount * 100,  # 100 centimes = 1 F CFA
        "currency": "XOF",
        "reference": reference,
        "paymentDetails": {"type": "redirect", "data": details},
    }
    try:
        return _payment_request(_call("POST", "/partner_api/payment_requests", body))
    except JekoError as exc:
        if exc.code == "third_party_payment_provider_error":
            # The operator refused at once (wrong number, no account…): a failed payment.
            return PaymentRequest(id="", status="error", reason="refusé par l'opérateur")
        if exc.status >= 500:
            raise NoAnswer(str(exc)) from exc
        logger.error("Jèko refused a payment request: %s", exc)
        raise provider_error(f"({exc})") from exc


def status(payment_request_id: str) -> PaymentRequest:
    try:
        return _payment_request(_call("GET", f"/partner_api/payment_requests/{payment_request_id}"))
    except (JekoError, NoAnswer) as exc:
        raise provider_error(f"({exc})") from exc


def stores() -> list[dict[str, Any]]:
    """The business's stores: where the API keys work and which ``JEKO_STORE_ID`` to pick."""
    try:
        data = _call("GET", "/partner_api/stores")
    except (JekoError, NoAnswer) as exc:
        raise provider_error(f"({exc})") from exc
    items = data.get("data", data) if isinstance(data, dict) else data
    return list(items) if isinstance(items, list) else []


def signature(secret: str, body: bytes) -> str:
    return hmac.new(secret.encode(), body, hashlib.sha256).hexdigest()


def verify_webhook(body: bytes, meta: dict[str, Any]) -> None:
    secret = settings.JEKO_WEBHOOK_SECRET
    header = str(meta.get(SIGNATURE_HEADER, "")).strip().lower()
    if not (secret and header and hmac.compare_digest(signature(secret, body), header)):
        raise DomainError("Signature invalide.", code="invalid_signature", status_code=403)
