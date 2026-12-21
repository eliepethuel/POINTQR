"""Billing API: the client's orders, payments and invoices; the Finance team's checks."""

import contextlib
from typing import Any

from django.conf import settings
from django.db.models import QuerySet
from django.http import HttpResponse
from django.views.decorators.csrf import csrf_exempt
from drf_spectacular.utils import OpenApiParameter, extend_schema
from rest_framework import mixins, viewsets
from rest_framework.decorators import action
from rest_framework.permissions import AllowAny
from rest_framework.renderers import JSONRenderer
from rest_framework.request import Request
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.accounts.permissions import IsOwner, IsPlatformFinance
from common.exceptions import DomainError
from common.renderers import PdfRenderer
from common.request import company_of

from . import providers, services
from .models import AddOn, Invoice, Payment, WebhookEvent
from .pdf import invoice_pdf
from .serializers import (
    AddOnSerializer,
    ConfirmPaymentSerializer,
    InvoiceSerializer,
    OrderSerializer,
    PaymentSerializer,
    PlacedOrderSerializer,
    PlatformInvoiceSerializer,
    QuoteSerializer,
)


def _quote(request: Request, data: dict[str, Any]) -> services.Quote:
    return services.quote(
        company_of(request),
        kind=data["kind"],
        offer=data.get("offer"),
        billing=data["billing"],
        months=data["months"],
        quantity=data["quantity"],
        promo_code=data.get("promo_code", ""),
    )


class QuoteView(APIView):
    permission_classes = [IsOwner]

    @extend_schema(operation_id="billing_quote", request=OrderSerializer, responses=QuoteSerializer)
    def post(self, request: Request) -> Response:
        payload = OrderSerializer(data=request.data)
        payload.is_valid(raise_exception=True)
        q = _quote(request, payload.validated_data)
        return Response(QuoteSerializer(q).data)


class PaymentViewSet(
    mixins.ListModelMixin, mixins.RetrieveModelMixin, viewsets.GenericViewSet[Payment]
):
    """The company's orders and payments (EF-62), seen by its main administrator."""

    serializer_class = PaymentSerializer
    permission_classes = [IsOwner]
    queryset = Payment.objects.none()

    def get_queryset(self) -> QuerySet[Payment]:
        return Payment.objects.filter(company=company_of(self.request)).select_related(
            "offer", "company", "invoice"
        )

    @extend_schema(
        operation_id="billing_order", request=OrderSerializer, responses=PlacedOrderSerializer
    )
    @action(detail=False, methods=["post"])
    def order(self, request: Request) -> Response:
        payload = OrderSerializer(data=request.data)
        payload.is_valid(raise_exception=True)
        q = _quote(request, payload.validated_data)
        payment = services.place_order(
            company_of(request), q, method=payload.validated_data["method"], author=request.user
        )
        checkout = providers.start(payment, phone=payload.validated_data.get("phone", ""))
        payment.refresh_from_db()
        transfer = payment.method == Payment.Method.TRANSFER
        return Response(
            {
                "payment": PaymentSerializer(payment).data,
                "transfer_details": settings.BANK_TRANSFER_DETAILS if transfer else None,
                "checkout_url": checkout.url,
                "confirm_on_phone": checkout.confirm_on_phone,
            },
            status=201,
        )

    @extend_schema(operation_id="billing_refresh", request=None, responses=PaymentSerializer)
    @action(detail=True, methods=["post"])
    def refresh(self, request: Request, pk: Any = None) -> Response:
        """Ask the provider where a pending Mobile Money payment stands."""
        return Response(PaymentSerializer(providers.refresh(self.get_object())).data)

    @extend_schema(operation_id="billing_cancel", request=None, responses=PaymentSerializer)
    @action(detail=True, methods=["post"])
    def cancel(self, request: Request, pk: Any = None) -> Response:
        """An order already paid on the phone is activated instead of cancelled."""
        payment = self.get_object()
        before = payment.status
        with contextlib.suppress(DomainError):  # provider unreachable: checked again later
            payment = providers.refresh(payment)
        if payment.status == before:
            payment = services.cancel(payment)
        return Response(PaymentSerializer(payment).data)

    @extend_schema(
        operation_id="billing_sandbox_complete", request=None, responses=InvoiceSerializer
    )
    @action(detail=True, methods=["post"], url_path="sandbox-complete")
    def sandbox_complete(self, request: Request, pk: Any = None) -> Response:
        """Local simulation of a successful Mobile Money payment (never in production)."""
        payment = self.get_object()
        if not providers.sandbox_enabled() or payment.method == Payment.Method.TRANSFER:
            raise DomainError("Simulation indisponible.", code="sandbox_disabled", status_code=404)
        invoice = services.mark_paid(payment, provider_reference="SANDBOX")
        return Response(InvoiceSerializer(invoice).data)


class InvoiceViewSet(
    mixins.ListModelMixin, mixins.RetrieveModelMixin, viewsets.GenericViewSet[Invoice]
):
    serializer_class = InvoiceSerializer
    permission_classes = [IsOwner]
    queryset = Invoice.objects.none()

    def get_queryset(self) -> QuerySet[Invoice]:
        return Invoice.objects.filter(company=company_of(self.request)).select_related("payment")

    @extend_schema(operation_id="billing_invoice_pdf", responses={(200, "application/pdf"): bytes})
    @action(detail=True, methods=["get"], renderer_classes=[PdfRenderer, JSONRenderer])
    def pdf(self, request: Request, pk: Any = None) -> HttpResponse:
        invoice = self.get_object()
        response = HttpResponse(invoice_pdf(invoice), content_type="application/pdf")
        response["Content-Disposition"] = f'attachment; filename="facture-{invoice.number}.pdf"'
        return response


class AddOnView(APIView):
    permission_classes = [IsOwner]

    @extend_schema(operation_id="billing_addons", responses=AddOnSerializer(many=True))
    def get(self, request: Request) -> Response:
        addons = AddOn.objects.filter(company=company_of(request))
        return Response(AddOnSerializer(addons, many=True).data)


@extend_schema(exclude=True)
class WebhookView(APIView):
    """Signed callback of the Mobile Money aggregator (see ``providers``)."""

    authentication_classes: list[Any] = []
    permission_classes = [AllowAny]

    @classmethod
    def as_view(cls, **initkwargs: Any) -> Any:
        return csrf_exempt(super().as_view(**initkwargs))

    def post(self, request: Request) -> Response:
        """Each call is kept (Control Center → Intégrations), whatever becomes of it."""
        provider = settings.PAYMENT_PROVIDER or "webhook"
        try:
            callback = providers.parse_callback(request.body, request.META)
        except DomainError as err:
            _webhook(provider, WebhookEvent.Outcome.REJECTED, detail=str(err.detail))
            raise
        if callback.status == "ignored":
            _webhook(provider, WebhookEvent.Outcome.IGNORED, callback=callback)
            return Response({"ok": True})
        payment = providers.find(callback)
        if payment is None:
            # Our reference is kept: an order still being recorded finds it (providers.refresh).
            _webhook(provider, WebhookEvent.Outcome.UNKNOWN, callback, detail=callback.reference)
            raise DomainError("Paiement inconnu.", code="unknown_payment", status_code=404)
        try:
            providers.settle(payment, callback.status, callback.provider_reference)
        except DomainError as err:
            _webhook(provider, WebhookEvent.Outcome.ERROR, callback, payment, str(err.detail))
            raise
        _webhook(provider, WebhookEvent.Outcome.PROCESSED, callback, payment)
        return Response({"ok": True})


def _webhook(
    provider: str,
    outcome: str,
    callback: Any = None,
    payment: Payment | None = None,
    detail: str = "",
) -> None:
    WebhookEvent.objects.create(
        provider=provider,
        outcome=outcome,
        status=str(getattr(callback, "status", ""))[:20],
        reference=str(getattr(callback, "provider_reference", "") or "")[:120],
        payment=payment,
        detail=detail[:300],
    )


# --- PointQR Finance team (EF-49) ------------------------------------------------------------


class PlatformPaymentViewSet(mixins.ListModelMixin, viewsets.GenericViewSet[Payment]):
    serializer_class = PaymentSerializer
    permission_classes = [IsPlatformFinance]
    queryset = Payment.objects.none()

    @extend_schema(parameters=[OpenApiParameter("status", str, required=False)])
    def list(self, request: Request, *args: Any, **kwargs: Any) -> Response:
        return super().list(request, *args, **kwargs)

    def get_queryset(self) -> QuerySet[Payment]:
        qs = Payment.objects.select_related("company", "offer", "invoice")
        status = self.request.query_params.get("status")
        return qs.filter(status=status) if status else qs

    @extend_schema(
        operation_id="platform_payments_confirm",
        request=ConfirmPaymentSerializer,
        responses=InvoiceSerializer,
    )
    @action(detail=True, methods=["post"])
    def confirm(self, request: Request, pk: Any = None) -> Response:
        """A transfer arrived on the account: the Finance team activates the order (EF-61)."""
        payload = ConfirmPaymentSerializer(data=request.data)
        payload.is_valid(raise_exception=True)
        invoice = services.mark_paid(
            self.get_object(),
            by=request.user,
            provider_reference=payload.validated_data.get("provider_reference", ""),
        )
        return Response(InvoiceSerializer(invoice).data)

    @extend_schema(
        operation_id="platform_payments_reject", request=None, responses=PaymentSerializer
    )
    @action(detail=True, methods=["post"])
    def reject(self, request: Request, pk: Any = None) -> Response:
        return Response(PaymentSerializer(services.fail(self.get_object())).data)


class PlatformInvoiceViewSet(mixins.ListModelMixin, viewsets.GenericViewSet[Invoice]):
    """Every invoice issued by PointQR (Finance), newest first, with its PDF."""

    serializer_class = PlatformInvoiceSerializer
    permission_classes = [IsPlatformFinance]
    queryset = Invoice.objects.none()
    search_fields = ["number", "payment__reference", "payment__provider_reference", "label"]

    def get_queryset(self) -> QuerySet[Invoice]:
        qs = Invoice.objects.select_related("payment")
        p = self.request.query_params
        if p.get("company"):
            qs = qs.filter(company_id=p["company"])
        if p.get("year"):
            qs = qs.filter(issued_at__year=p["year"])
        return qs

    @extend_schema(
        operation_id="platform_invoices_list",
        parameters=[
            OpenApiParameter("company", str, required=False),
            OpenApiParameter("year", int, required=False),
        ],
    )
    def list(self, request: Request, *args: Any, **kwargs: Any) -> Response:
        return super().list(request, *args, **kwargs)

    @extend_schema(operation_id="platform_invoice_pdf", responses={(200, "application/pdf"): bytes})
    @action(detail=True, methods=["get"], renderer_classes=[PdfRenderer, JSONRenderer])
    def pdf(self, request: Request, pk: Any = None) -> HttpResponse:
        invoice = self.get_object()
        response = HttpResponse(invoice_pdf(invoice), content_type="application/pdf")
        response["Content-Disposition"] = f'attachment; filename="facture-{invoice.number}.pdf"'
        return response
