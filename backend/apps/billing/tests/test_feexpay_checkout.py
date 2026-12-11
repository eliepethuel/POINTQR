"""Paying with FeexPay: order, webhook, client's return and periodic check (ADR-0022)."""

import json
import time
from unittest import mock

import pytest
from django.test import override_settings

from apps.accounts.models import Role
from apps.billing import feexpay
from apps.billing.models import Payment
from apps.billing.tasks import check_pending_payments
from apps.tenancy import lifecycle
from tests import factories

pytestmark = pytest.mark.django_db

SECRET = "fxp_whsec_test_secret"
FEEXPAY = override_settings(
    PAYMENT_PROVIDER="feexpay",
    FEEXPAY_API_URL="https://sandbox-api.feexpay.me",
    FEEXPAY_API_KEY="test_key_abc",
    FEEXPAY_SHOP_ID="shop-1",
    FEEXPAY_WEBHOOK_SECRET=SECRET,
)


@pytest.fixture
def free_company():
    return factories.CompanyFactory(subscription="gratuit")


@pytest.fixture
def owner(free_company, make_client):
    return make_client(free_company, Role.OWNER)


def _order(owner, answer, **body):
    body = {"kind": "subscription", "offer": "starter", **body}
    with mock.patch.object(feexpay, "_call", return_value=answer) as call:
        res = owner.post("/api/v1/billing/payments/order/", body, format="json")
    return res, call


def _webhook(client, payload, *, event="transaction.successful", secret=SECRET):
    raw = json.dumps(payload).encode()
    timestamp, delivery = str(int(time.time())), "9b2f6c1e-4d7a-4b8e-a1c3-5e6f7a8b9c0d"
    return client.post(
        "/api/v1/billing/webhook/",
        raw,
        content_type="application/json",
        HTTP_X_FEEXPAY_TIMESTAMP=timestamp,
        HTTP_X_FEEXPAY_DELIVERY_ID=delivery,
        HTTP_X_FEEXPAY_EVENT=event,
        HTTP_X_FEEXPAY_SIGNATURE="v1=" + feexpay.signature(secret, timestamp, delivery, raw),
    )


def _pending_wave(owner) -> Payment:
    res, _ = _order(
        owner,
        {"reference": "fx-1", "status": "PENDING", "payment_url": "https://pay.wave.com/x"},
        method="wave",
        phone="07 00 00 00 00",
    )
    assert res.status_code == 201, res.json()
    return Payment.objects.get(reference=res.json()["payment"]["reference"])


@FEEXPAY
def test_wave_opens_the_payment_page_and_keeps_the_feexpay_reference(owner):
    res, call = _order(
        owner,
        {"reference": "fx-1", "status": "PENDING", "payment_url": "https://pay.wave.com/x"},
        method="wave",
        phone="07 00 00 00 00",
    )
    assert res.status_code == 201
    body = res.json()
    assert body["checkout_url"] == "https://pay.wave.com/x"
    assert body["confirm_on_phone"] is False
    assert body["payment"]["provider_reference"] == "fx-1"
    sent = call.call_args.args[2]
    assert sent["phoneNumber"] == "2250700000000"
    assert sent["amount"] == body["payment"]["amount_ttc"]
    assert sent["callback_info"] == body["payment"]["reference"]


@FEEXPAY
def test_mtn_is_confirmed_on_the_phone(owner):
    res, _ = _order(
        owner, {"reference": "fx-2", "status": "PENDING"}, method="mtn_momo", phone="0500000000"
    )
    assert res.status_code == 201
    assert res.json()["checkout_url"] is None and res.json()["confirm_on_phone"] is True


@FEEXPAY
def test_the_payer_number_is_required(owner):
    res, call = _order(owner, {}, method="orange_money")
    assert res.status_code == 422 and res.json()["code"] == "invalid_phone"
    call.assert_not_called()


@FEEXPAY
def test_an_immediate_refusal_is_recorded_and_explained(owner):
    res, _ = _order(
        owner,
        {"reference": "fx-3", "status": "FAILED", "reason": "PAYER_NOT_FOUND"},
        method="mtn_momo",
        phone="0500000000",
    )
    assert res.status_code == 422 and res.json()["code"] == "payment_refused"
    assert "PAYER_NOT_FOUND" in res.json()["detail"]
    assert Payment.objects.get(provider_reference="fx-3").status == "failed"


@FEEXPAY
def test_an_unreachable_provider_leaves_no_order_behind(owner):
    def down(*args, **kwargs):
        raise feexpay._provider_error()

    with mock.patch.object(feexpay, "_call", side_effect=down):
        res = owner.post(
            "/api/v1/billing/payments/order/",
            {"kind": "subscription", "offer": "starter", "method": "wave", "phone": "0700000000"},
            format="json",
        )
    assert res.status_code == 502 and res.json()["code"] == "provider_error"
    assert not Payment.objects.exists()


@FEEXPAY
def test_a_signed_webhook_activates_the_offer_once(free_company, owner, client):
    payment = _pending_wave(owner)
    payload = {
        "reference": "fx-1",
        "status": "SUCCESSFUL",
        "amount": payment.amount_ttc,
        "callback_info": payment.reference,
    }
    assert _webhook(client, payload).status_code == 200
    assert _webhook(client, payload).status_code == 200  # delivered twice: changes nothing
    payment.refresh_from_db()
    assert payment.status == "paid" and payment.invoice is not None
    assert lifecycle.state(free_company).offer.code == "starter"


@FEEXPAY
def test_a_failed_webhook_marks_the_payment_failed(owner, client):
    payment = _pending_wave(owner)
    payload = {"reference": "fx-1", "status": "FAILED", "callback_info": payment.reference}
    assert _webhook(client, payload, event="transaction.failed").status_code == 200
    payment.refresh_from_db()
    assert payment.status == "failed"


@FEEXPAY
def test_the_payment_is_found_by_the_feexpay_reference_alone(owner, client):
    payment = _pending_wave(owner)
    assert _webhook(client, {"reference": "fx-1", "status": "SUCCESSFUL"}).status_code == 200
    payment.refresh_from_db()
    assert payment.status == "paid"


@FEEXPAY
def test_a_forged_webhook_is_refused(owner, client):
    payment = _pending_wave(owner)
    payload = {"reference": "fx-1", "status": "SUCCESSFUL", "callback_info": payment.reference}
    assert _webhook(client, payload, secret="fxp_whsec_wrong").status_code == 403
    payment.refresh_from_db()
    assert payment.status == "pending"


@FEEXPAY
def test_payout_events_are_ignored(client):
    res = _webhook(client, {"reference": "po-1", "status": "SUCCESSFUL"}, event="payout.successful")
    assert res.status_code == 200


@FEEXPAY
def test_the_client_return_asks_feexpay_for_the_status(owner):
    payment = _pending_wave(owner)
    with mock.patch.object(
        feexpay, "_call", return_value={"reference": "fx-1", "status": "SUCCESSFUL"}
    ):
        res = owner.post(f"/api/v1/billing/payments/{payment.id}/refresh/")
    assert res.status_code == 200 and res.json()["status"] == "paid"


@FEEXPAY
def test_the_periodic_check_settles_lost_webhooks(owner):
    payment = _pending_wave(owner)
    with mock.patch.object(
        feexpay, "_call", return_value={"reference": "fx-1", "status": "SUCCESSFUL"}
    ):
        assert check_pending_payments() == 1
    payment.refresh_from_db()
    assert payment.status == "paid"


@FEEXPAY
def test_the_periodic_check_leaves_payments_still_in_progress(owner):
    payment = _pending_wave(owner)
    with mock.patch.object(
        feexpay, "_call", return_value={"reference": "fx-1", "status": "PENDING"}
    ):
        assert check_pending_payments() == 0
    payment.refresh_from_db()
    assert payment.status == "pending"
