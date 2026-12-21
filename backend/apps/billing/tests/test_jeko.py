"""Paying with Jèko: order, webhook, client's return and periodic check (ADR-0025)."""

import json
from io import StringIO
from unittest import mock

import pytest
from django.core.management import CommandError, call_command
from django.test import override_settings

from apps.accounts.models import Role
from apps.billing import jeko
from apps.billing.models import Payment
from apps.billing.tasks import check_pending_payments
from apps.tenancy import lifecycle
from common.exceptions import DomainError
from tests import factories

pytestmark = pytest.mark.django_db

SECRET = "jeko_webhook_secret_test"
JEKO = override_settings(
    PAYMENT_PROVIDER="jeko",
    JEKO_API_URL="https://api.jeko.africa",
    JEKO_API_KEY="key-test",
    JEKO_API_KEY_ID="key-id-test",
    JEKO_STORE_ID="store-1",
    JEKO_WEBHOOK_SECRET=SECRET,
    JEKO_DIRECT=True,
    FRONTEND_URL="https://pointqr.app",
)


def _request(status="pending", redirect="https://pay.wave.com/c/x", **extra):
    return {"id": "pr-1", "status": status, "redirectUrl": redirect, "errorReason": None, **extra}


@pytest.fixture
def free_company():
    return factories.CompanyFactory(subscription="gratuit")


@pytest.fixture
def owner(free_company, make_client):
    return make_client(free_company, Role.OWNER)


def _order(owner, answer=None, *, side_effect=None, **body):
    body = {"kind": "subscription", "offer": "starter", **body}
    with mock.patch.object(jeko, "_call", return_value=answer, side_effect=side_effect) as call:
        res = owner.post("/api/v1/billing/payments/order/", body, format="json")
    return res, call


def _pending_wave(owner) -> Payment:
    res, _ = _order(owner, _request(), method="wave", phone="07 00 00 00 00")
    assert res.status_code == 201, res.json()
    return Payment.objects.get(reference=res.json()["payment"]["reference"])


def _webhook(client, payload, *, event="TRANSACTION_COMPLETED", secret=SECRET, status="success"):
    raw = json.dumps(payload).encode()
    with mock.patch.object(jeko, "_call", return_value=_request(status=status)) as call:
        res = client.post(
            "/api/v1/billing/webhook/",
            raw,
            content_type="application/json",
            HTTP_JEKO_EVENT=event,
            HTTP_JEKO_SIGNATURE=jeko.signature(secret, raw),
            HTTP_JEKO_WEBHOOK_VERSION="1",
        )
    return res, call


def _completed(payment: Payment) -> dict:
    return {
        "id": "tx-1",
        "amount": {"amount": payment.amount_ttc, "currency": "XOF"},
        "status": "success",
        "paymentMethod": "wave",
        "transactionType": "payment",
        "storeId": "store-1",
        "transactionDetails": {"id": "pr-1", "reference": payment.reference},
    }


# --- client ---------------------------------------------------------------------------------


@pytest.mark.parametrize(
    ("raw", "expected"),
    [
        ("07 00 00 00 00", "+2250700000000"),
        ("+225 05 12 34 56 78", "+2250512345678"),
        ("2250101010101", "+2250101010101"),
    ],
)
def test_payer_numbers_are_sent_with_the_country_code(raw, expected):
    assert jeko.payer_phone(raw) == expected


@pytest.mark.parametrize("raw", ["", "0700000", "0900000000", "+33 6 12 34 56 78"])
def test_numbers_jeko_would_refuse_are_refused_first(raw):
    with pytest.raises(DomainError) as exc:
        jeko.payer_phone(raw)
    assert exc.value.get_codes() == "invalid_phone"


def test_the_signature_is_the_hmac_of_the_raw_body():
    with override_settings(JEKO_WEBHOOK_SECRET=SECRET):
        body = b'{"id":"tx-1"}'
        jeko.verify_webhook(body, {jeko.SIGNATURE_HEADER: jeko.signature(SECRET, body)})
        with pytest.raises(DomainError):
            jeko.verify_webhook(body + b" ", {jeko.SIGNATURE_HEADER: jeko.signature(SECRET, body)})
        with pytest.raises(DomainError):
            jeko.verify_webhook(body, {})


@JEKO
def test_hosted_mode_sends_the_payer_to_the_jeko_page():
    with (
        override_settings(JEKO_DIRECT=False),
        mock.patch.object(
            jeko,
            "_call",
            return_value=_request(redirect="https://pay.jeko.africa/pay_request/pr/pr-1"),
        ) as call,
    ):
        request = jeko.request_payment(
            method="mtn_momo", amount=24_900, phone="", reference="PQR-X", return_url="https://x"
        )
    sent = call.call_args.args[2]["paymentDetails"]["data"]
    assert "payerPhone" not in sent and "forceProviderDirect" not in sent
    assert request.redirect_url == "https://pay.jeko.africa/pay_request/pr/pr-1"


# --- ordering -------------------------------------------------------------------------------


@JEKO
def test_wave_opens_the_operator_page_and_keeps_the_jeko_request_id(owner):
    res, call = _order(owner, _request(), method="wave", phone="07 00 00 00 00")
    assert res.status_code == 201, res.json()
    body = res.json()
    assert body["checkout_url"] == "https://pay.wave.com/c/x"
    assert body["confirm_on_phone"] is False
    assert body["payment"]["provider_reference"] == "pr-1"
    method, path, sent = call.call_args.args
    assert (method, path) == ("POST", "/partner_api/payment_requests")
    assert sent["storeId"] == "store-1"
    assert sent["amountCents"] == body["payment"]["amount_ttc"] * 100
    assert sent["currency"] == "XOF"
    assert sent["reference"] == body["payment"]["reference"]
    details = sent["paymentDetails"]
    assert details["type"] == "redirect"
    assert details["data"]["paymentMethod"] == "wave"
    assert details["data"]["forceProviderDirect"] is True
    assert details["data"]["payerPhone"] == "+2250700000000"
    assert details["data"]["successUrl"].startswith("https://pointqr.app/app/abonnement?paiement=")


@JEKO
@pytest.mark.parametrize(("method", "jeko_method"), [("mtn_momo", "mtn"), ("moov_money", "moov")])
def test_mtn_and_moov_are_confirmed_on_the_phone(owner, method, jeko_method):
    res, call = _order(
        owner, _request(redirect="https://pay.jeko.africa/x"), method=method, phone="0500000000"
    )
    assert res.status_code == 201, res.json()
    assert res.json()["checkout_url"] is None and res.json()["confirm_on_phone"] is True
    assert call.call_args.args[2]["paymentDetails"]["data"]["paymentMethod"] == jeko_method


@JEKO
def test_djamo_and_orange_open_a_page(owner):
    for method, jeko_method in (("djamo", "djamo"), ("orange_money", "orange")):
        res, call = _order(owner, _request(), method=method, phone="0700000000")
        assert res.status_code == 201, res.json()
        assert res.json()["checkout_url"] == "https://pay.wave.com/c/x"
        assert call.call_args.args[2]["paymentDetails"]["data"]["paymentMethod"] == jeko_method


@JEKO
def test_the_payer_number_is_required_in_direct_mode(owner):
    res, call = _order(owner, _request(), method="orange_money")
    assert res.status_code == 422 and res.json()["code"] == "invalid_phone"
    call.assert_not_called()


@JEKO
def test_an_immediate_refusal_by_the_operator_is_recorded_and_explained(owner):
    refused = jeko.JekoError(400, "third_party_payment_provider_error")
    res, _ = _order(owner, side_effect=refused, method="wave", phone="0700000000")
    assert res.status_code == 422 and res.json()["code"] == "payment_refused"
    assert "refusé par l'opérateur" in res.json()["detail"]
    assert Payment.objects.get().status == "failed"


@JEKO
@pytest.mark.parametrize(
    "code", ["business_not_enabled_for_api_access", "monthly_collection_limit_exceeded"]
)
def test_a_jeko_account_problem_leaves_no_order_behind(owner, code):
    res, _ = _order(owner, side_effect=jeko.JekoError(403, code), method="wave", phone="0700000000")
    assert res.status_code == 502 and res.json()["code"] == "provider_error"
    assert not Payment.objects.exists()


@JEKO
def test_an_unreachable_jeko_leaves_no_order_behind(owner):
    res, _ = _order(owner, side_effect=jeko.provider_error(), method="wave", phone="0700000000")
    assert res.status_code == 502
    assert not Payment.objects.exists()


# --- webhook --------------------------------------------------------------------------------


@JEKO
def test_a_signed_notification_activates_the_offer_once(free_company, owner, client):
    payment = _pending_wave(owner)
    res, call = _webhook(client, _completed(payment))
    assert res.status_code == 200
    call.assert_called_once_with("GET", "/partner_api/payment_requests/pr-1")  # read back
    assert _webhook(client, _completed(payment))[0].status_code == 200  # twice: changes nothing
    payment.refresh_from_db()
    assert payment.status == "paid" and payment.invoice is not None
    assert lifecycle.state(free_company).offer.code == "starter"


@JEKO
def test_a_replayed_notification_does_not_pay_a_request_still_pending(owner, client):
    payment = _pending_wave(owner)
    res, _ = _webhook(client, _completed(payment), status="pending")
    assert res.status_code == 200
    payment.refresh_from_db()
    assert payment.status == "pending"


@JEKO
def test_the_payment_is_found_by_the_jeko_request_id_alone(owner, client):
    payment = _pending_wave(owner)
    payload = _completed(payment)
    payload["transactionDetails"]["reference"] = ""
    assert _webhook(client, payload)[0].status_code == 200
    payment.refresh_from_db()
    assert payment.status == "paid"


@JEKO
def test_a_forged_notification_is_refused(owner, client):
    payment = _pending_wave(owner)
    res, call = _webhook(client, _completed(payment), secret="wrong-secret")
    assert res.status_code == 403
    call.assert_not_called()
    payment.refresh_from_db()
    assert payment.status == "pending"


@JEKO
def test_transfers_and_other_events_are_ignored(owner, client):
    payment = _pending_wave(owner)
    transfer = _completed(payment) | {"transactionType": "transfer"}
    assert _webhook(client, transfer)[0].status_code == 200
    assert _webhook(client, _completed(payment), event="ESCROW_HELD")[0].status_code == 200
    payment.refresh_from_db()
    assert payment.status == "pending"


# --- client's return and periodic check -----------------------------------------------------


@JEKO
def test_the_client_return_reads_a_failure_jeko_never_notifies(owner):
    payment = _pending_wave(owner)
    with mock.patch.object(jeko, "_call", return_value=_request("error", errorReason="EXPIRED")):
        res = owner.post(f"/api/v1/billing/payments/{payment.id}/refresh/")
    assert res.status_code == 200 and res.json()["status"] == "failed"


@JEKO
def test_the_periodic_check_settles_lost_notifications(owner):
    payment = _pending_wave(owner)
    with mock.patch.object(jeko, "_call", return_value=_request("success")):
        assert check_pending_payments() == 1
    payment.refresh_from_db()
    assert payment.status == "paid"


@JEKO
def test_the_periodic_check_leaves_payments_still_in_progress(owner):
    payment = _pending_wave(owner)
    with mock.patch.object(jeko, "_call", return_value=_request("pending")):
        assert check_pending_payments() == 0
    payment.refresh_from_db()
    assert payment.status == "pending"


# --- a payment is never lost ----------------------------------------------------------------


@JEKO
def test_an_order_cancelled_then_paid_on_the_phone_is_activated(free_company, owner, client):
    payment = _pending_wave(owner)
    with mock.patch.object(jeko, "_call", return_value=_request("pending")):
        res = owner.post(f"/api/v1/billing/payments/{payment.id}/cancel/")
    assert res.status_code == 200 and res.json()["status"] == "cancelled"
    assert _webhook(client, _completed(payment))[0].status_code == 200
    payment.refresh_from_db()
    assert payment.status == "paid" and payment.invoice is not None
    assert lifecycle.state(free_company).offer.code == "starter"


@JEKO
def test_the_periodic_check_covers_cancelled_orders(owner):
    payment = _pending_wave(owner)
    Payment.objects.filter(id=payment.id).update(status="cancelled")
    with mock.patch.object(jeko, "_call", return_value=_request("success")):
        assert check_pending_payments() == 1
    payment.refresh_from_db()
    assert payment.status == "paid"


@JEKO
def test_cancelling_an_order_already_paid_activates_it(owner):
    payment = _pending_wave(owner)
    with mock.patch.object(jeko, "_call", return_value=_request("success")):
        res = owner.post(f"/api/v1/billing/payments/{payment.id}/cancel/")
    assert res.status_code == 200 and res.json()["status"] == "paid"


@JEKO
def test_cancelling_works_while_jeko_is_unreachable(owner):
    payment = _pending_wave(owner)
    with mock.patch.object(jeko, "_call", side_effect=jeko.NoAnswer("timeout")):
        res = owner.post(f"/api/v1/billing/payments/{payment.id}/cancel/")
    assert res.status_code == 200 and res.json()["status"] == "cancelled"


@JEKO
@pytest.mark.parametrize("silence", [TimeoutError("read"), ConnectionResetError(), b"<html>"])
def test_an_order_jeko_never_answered_is_kept_and_paid_later(free_company, owner, client, silence):
    answer = mock.MagicMock()
    answer.__enter__.return_value.read.return_value = silence
    how = {"return_value": answer} if isinstance(silence, bytes) else {"side_effect": silence}
    with mock.patch("urllib.request.urlopen", **how):
        res = owner.post(
            "/api/v1/billing/payments/order/",
            {"kind": "subscription", "offer": "starter", "method": "wave", "phone": "0700000000"},
            format="json",
        )
    assert res.status_code == 409 and res.json()["code"] == "payment_unconfirmed"
    payment = Payment.objects.get()
    assert payment.status == "pending" and payment.reference in res.json()["detail"]
    assert _webhook(client, _completed(payment))[0].status_code == 200
    payment.refresh_from_db()
    assert payment.status == "paid"


@JEKO
def test_a_notification_received_before_the_order_is_recorded_is_not_lost(owner, client):
    payment = _pending_wave(owner)
    payload = _completed(payment)
    # As if Jèko had notified while the order was still waiting for its answer.
    Payment.objects.filter(id=payment.id).update(provider_reference="", reference="PQR-LATER")
    assert _webhook(client, payload)[0].status_code == 404
    Payment.objects.filter(id=payment.id).update(reference=payment.reference)
    with mock.patch.object(jeko, "_call", return_value=_request("success")) as call:
        assert check_pending_payments() == 1
    call.assert_called_once_with("GET", "/partner_api/payment_requests/pr-1")


# --- setup command --------------------------------------------------------------------------


@JEKO
def test_the_setup_command_lists_the_stores():
    out = StringIO()
    stores = {"data": [{"id": "store-1", "name": "PointQR"}, {"id": "store-2", "name": "Tests"}]}
    with mock.patch.object(jeko, "_call", return_value=stores):
        call_command("jeko_stores", stdout=out)
    assert "store-1  PointQR ← JEKO_STORE_ID" in out.getvalue()
    assert "store-2  Tests" in out.getvalue()


@override_settings(JEKO_API_KEY="", JEKO_API_KEY_ID="")
def test_the_setup_command_needs_the_keys():
    with pytest.raises(CommandError):
        call_command("jeko_stores")
