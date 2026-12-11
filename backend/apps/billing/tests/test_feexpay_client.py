"""FeexPay client: phone numbers, requests sent, signature of the webhooks (ADR-0022)."""

import io
import json
import urllib.error
from typing import Any
from unittest import mock

import pytest
from django.test import override_settings

from apps.billing import feexpay
from common.exceptions import DomainError

FEEXPAY = {
    "FEEXPAY_API_URL": "https://sandbox-api.feexpay.me",
    "FEEXPAY_API_KEY": "test_key_abc",
    "FEEXPAY_SHOP_ID": "shop-1",
    "FEEXPAY_WEBHOOK_SECRET": "fxp_whsec_test_9vQ2kXr7LmN4pT8wZ1yB6cD3fH5jK0sA",
}


class _Response(io.BytesIO):
    def __enter__(self) -> "_Response":
        return self

    def __exit__(self, *args: Any) -> None:
        self.close()


def _answer(payload: dict[str, Any]) -> mock.MagicMock:
    return mock.MagicMock(return_value=_Response(json.dumps(payload).encode()))


@pytest.mark.parametrize(
    ("raw", "expected"),
    [
        ("07 00 00 00 00", "2250700000000"),
        ("+225 01-02-03-04-05", "2250102030405"),
        ("2250500000000", "2250500000000"),
    ],
)
def test_ivorian_numbers_are_normalized(raw, expected):
    assert feexpay.normalize_phone(raw) == expected


@pytest.mark.parametrize("raw", ["", "0700", "+33 6 12 34 56 78", "abc"])
def test_a_wrong_number_is_refused(raw):
    with pytest.raises(DomainError) as exc:
        feexpay.normalize_phone(raw)
    assert exc.value.get_codes() == "invalid_phone"


@override_settings(**FEEXPAY)
def test_wave_sends_the_amount_the_reference_and_the_return_url():
    urlopen = _answer(
        {
            "reference": "fx-1",
            "status": "PENDING",
            "payment_url": "https://pay.wave.com/x",
        }
    )
    with mock.patch("urllib.request.urlopen", urlopen):
        tx = feexpay.request_to_pay(
            method="wave",
            amount=29382,
            phone="2250700000000",
            reference="PQR-2026-0001",
            idempotency_key="3f2b8c1e-9a4d-4e7b-8c2a-1d5e6f7a8b9c",
            return_url="https://app.pointqr.ci/app/abonnement?paiement=PQR-2026-0001",
        )
    request = urlopen.call_args.args[0]
    assert request.full_url == (
        "https://sandbox-api.feexpay.me/api/transactions/public/requesttopay/wave_ci"
    )
    assert request.get_header("Authorization") == "Bearer test_key_abc"
    assert request.get_header("Idempotency-key") == "3f2b8c1e-9a4d-4e7b-8c2a-1d5e6f7a8b9c"
    body = json.loads(request.data)
    assert body["shop"] == "shop-1" and body["amount"] == 29382
    assert body["callback_info"] == "PQR-2026-0001"
    assert body["return_url"].endswith("paiement=PQR-2026-0001")
    assert tx == feexpay.Transaction("fx-1", "PENDING", "https://pay.wave.com/x")


@override_settings(**FEEXPAY)
def test_mtn_is_confirmed_on_the_phone_without_return_url():
    urlopen = _answer({"reference": "fx-2", "status": "PENDING"})
    with mock.patch("urllib.request.urlopen", urlopen):
        tx = feexpay.request_to_pay(
            method="mtn_momo",
            amount=11682,
            phone="2250500000000",
            reference="PQR-2026-0002",
            idempotency_key="1d5e6f7a-8b9c-4e7b-8c2a-3f2b8c1e9a4d",
            return_url="https://app.pointqr.ci/app/abonnement",
        )
    request = urlopen.call_args.args[0]
    assert request.full_url.endswith("/requesttopay/mtn_ci")
    assert "return_url" not in json.loads(request.data)
    assert tx.payment_url is None and tx.status == "PENDING"


@override_settings(**FEEXPAY)
def test_amounts_outside_the_mobile_money_limits_are_refused():
    with pytest.raises(DomainError) as exc:
        feexpay.request_to_pay(
            method="wave",
            amount=2_500_000,
            phone="2250700000000",
            reference="PQR-2026-0003",
            idempotency_key="1d5e6f7a-8b9c-4e7b-8c2a-3f2b8c1e9a4d",
            return_url="https://app.pointqr.ci",
        )
    assert exc.value.get_codes() == "amount_out_of_range"


@override_settings(**FEEXPAY)
def test_a_provider_error_becomes_a_502():
    error = urllib.error.HTTPError(
        "https://sandbox-api.feexpay.me",
        503,
        "Service Unavailable",
        {},  # type: ignore[arg-type]
        io.BytesIO(b'{"statusCode":503,"message":"Network under maintenance"}'),
    )
    with (
        mock.patch("urllib.request.urlopen", side_effect=error),
        pytest.raises(DomainError) as exc,
    ):
        feexpay.status("fx-1")
    assert exc.value.status_code == 502 and exc.value.get_codes() == "provider_error"


@override_settings(**FEEXPAY)
def test_status_reads_the_final_state_and_the_reason():
    with mock.patch(
        "urllib.request.urlopen",
        _answer({"reference": "fx-1", "status": "FAILED", "reason": "PAYER_NOT_FOUND"}),
    ):
        tx = feexpay.status("fx-1")
    assert tx.status == "FAILED" and tx.reason == "PAYER_NOT_FOUND"


def test_the_signature_matches_the_official_test_vector():
    body = (
        b'{"reference":"1e636dff-6b81-499e-bf8b-64b4a07a02a8","status":"SUCCESSFUL","amount":250}'
    )
    assert feexpay.signature(
        FEEXPAY["FEEXPAY_WEBHOOK_SECRET"],
        "1762790400",
        "9b2f6c1e-4d7a-4b8e-a1c3-5e6f7a8b9c0d",
        body,
    ) == ("eea4da5dab69a92b2daf07af713c0a474b7bcc1fdaf5b4bea38ff22b63300664")


def _meta(signature: str, timestamp: str = "1762790400") -> dict[str, str]:
    return {
        feexpay.TIMESTAMP_HEADER: timestamp,
        feexpay.DELIVERY_HEADER: "9b2f6c1e-4d7a-4b8e-a1c3-5e6f7a8b9c0d",
        feexpay.SIGNATURE_HEADER: signature,
    }


@override_settings(**FEEXPAY)
def test_a_webhook_signed_with_the_secret_is_accepted_even_during_a_rotation():
    body = b'{"reference":"fx-1","status":"SUCCESSFUL"}'
    good = feexpay.signature(
        FEEXPAY["FEEXPAY_WEBHOOK_SECRET"],
        "1762790400",
        "9b2f6c1e-4d7a-4b8e-a1c3-5e6f7a8b9c0d",
        body,
    )
    feexpay.verify_webhook(body, _meta(f"v1={'0' * 64},v1={good}"), now=1762790500)


@override_settings(**FEEXPAY)
@pytest.mark.parametrize(
    ("signature", "now"),
    [
        ("v1=" + "0" * 64, 1762790400),  # forged
        ("", 1762790400),  # unsigned
        (None, 1762790400 + 301),  # replayed more than 5 minutes later
    ],
)
def test_forged_unsigned_or_old_webhooks_are_refused(signature, now):
    body = b'{"reference":"fx-1","status":"SUCCESSFUL"}'
    if signature is None:
        good = feexpay.signature(
            FEEXPAY["FEEXPAY_WEBHOOK_SECRET"],
            "1762790400",
            "9b2f6c1e-4d7a-4b8e-a1c3-5e6f7a8b9c0d",
            body,
        )
        signature = f"v1={good}"
    with pytest.raises(DomainError) as exc:
        feexpay.verify_webhook(body, _meta(signature), now=now)
    assert exc.value.status_code == 403
