"""Safety net for Mobile Money payments (ADR-0022).

A Jèko or FeexPay webhook may be late or lost, and Jèko never notifies failures: every few minutes, the
recent pending payments are checked against the provider, so a paid order is never left waiting.
Cancelled orders are checked too: the payer may have confirmed on the phone after cancelling.
"""

import logging
from datetime import timedelta

from celery import shared_task
from django.conf import settings
from django.utils import timezone

from common.exceptions import DomainError

from . import providers
from .models import Payment

logger = logging.getLogger(__name__)

#: Older pending orders are left to the client (cancel) and to the Finance team.
CHECK_WINDOW = timedelta(hours=48)


@shared_task(name="billing.check_pending_payments")
def check_pending_payments() -> int:
    if settings.PAYMENT_PROVIDER not in providers.ONLINE_PROVIDERS:
        return 0
    unsettled = Payment.objects.filter(
        status__in=providers.UNSETTLED,
        created_at__gte=timezone.now() - CHECK_WINDOW,
    ).exclude(method=Payment.Method.TRANSFER)
    settled = 0
    for payment in unsettled:
        try:
            before = payment.status
            if providers.refresh(payment).status != before:
                settled += 1
        except DomainError:
            logger.warning("Mobile Money check failed for %s", payment.reference, exc_info=True)
    return settled
