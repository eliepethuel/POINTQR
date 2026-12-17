from typing import Any

from rest_framework import serializers

from apps.tenancy.models import Offer, Subscription

from .models import AddOn, Invoice, Payment


class OrderSerializer(serializers.Serializer[Any]):
    """What the main administrator orders (EF-61, EF-63)."""

    kind = serializers.ChoiceField(choices=Payment.Kind.choices)
    offer = serializers.SlugRelatedField(
        slug_field="code", queryset=Offer.objects.all(), required=False, allow_null=True
    )
    billing = serializers.ChoiceField(
        choices=Subscription.Billing.choices, default=Subscription.Billing.MONTHLY
    )
    months = serializers.IntegerField(min_value=1, max_value=12, default=1)
    quantity = serializers.IntegerField(min_value=1, max_value=250, default=1)
    method = serializers.ChoiceField(
        choices=Payment.Method.choices, default=Payment.Method.TRANSFER
    )
    promo_code = serializers.CharField(required=False, allow_blank=True, max_length=32)
    phone = serializers.CharField(
        required=False,
        allow_blank=True,
        max_length=20,
        write_only=True,
        help_text="Numéro Mobile Money du payeur, par exemple 07 00 00 00 00.",
    )


class QuoteSerializer(serializers.Serializer[Any]):
    kind = serializers.CharField()
    designation = serializers.CharField(source="label")
    billing = serializers.CharField()
    months = serializers.IntegerField()
    quantity = serializers.IntegerField()
    amount_ht = serializers.IntegerField()
    discount = serializers.IntegerField()
    vat_rate = serializers.DecimalField(max_digits=4, decimal_places=2)
    vat = serializers.IntegerField()
    amount_ttc = serializers.IntegerField()
    promo_code = serializers.CharField(source="promo.code", default="", read_only=True)


class PaymentSerializer(serializers.ModelSerializer[Payment]):
    offer_name = serializers.CharField(source="offer.name", read_only=True, default="")
    company_name = serializers.SerializerMethodField()
    invoice_id = serializers.SerializerMethodField()
    invoice_number = serializers.SerializerMethodField()

    class Meta:
        model = Payment
        fields = [
            "id",
            "reference",
            "company_name",
            "kind",
            "offer_name",
            "billing",
            "months",
            "quantity",
            "amount_ht",
            "discount",
            "vat_rate",
            "vat",
            "amount_ttc",
            "method",
            "provider_reference",
            "status",
            "created_at",
            "paid_at",
            "invoice_id",
            "invoice_number",
        ]
        read_only_fields = fields

    def get_company_name(self, obj: Payment) -> str:
        """A deleted company leaves its paid orders: the invoice still names the client."""
        if obj.company is not None:
            return obj.company.legal_name
        invoice = getattr(obj, "invoice", None)
        return str(invoice.customer.get("legal_name", "")) if invoice else ""

    def get_invoice_id(self, obj: Payment) -> str | None:
        invoice = getattr(obj, "invoice", None)
        return str(invoice.id) if invoice else None

    def get_invoice_number(self, obj: Payment) -> str | None:
        invoice = getattr(obj, "invoice", None)
        return invoice.number if invoice else None


class PlacedOrderSerializer(serializers.Serializer[Any]):
    payment = PaymentSerializer()
    transfer_details = serializers.CharField(allow_null=True)
    checkout_url = serializers.CharField(allow_null=True)
    confirm_on_phone = serializers.BooleanField(
        help_text="Le payeur valide le paiement sur son téléphone (MTN, Moov)."
    )


class InvoiceSerializer(serializers.ModelSerializer[Invoice]):
    reference = serializers.CharField(source="payment.reference", read_only=True)

    class Meta:
        model = Invoice
        fields = [
            "id",
            "number",
            "reference",
            "label",
            "period_start",
            "period_end",
            "amount_ht",
            "discount",
            "vat_rate",
            "vat",
            "amount_ttc",
            "issued_at",
        ]
        read_only_fields = fields


class PlatformInvoiceSerializer(InvoiceSerializer):
    """An invoice in the Finance team's list: which client, paid how."""

    company_id = serializers.UUIDField(read_only=True, allow_null=True)
    customer_name = serializers.SerializerMethodField()
    method = serializers.CharField(source="payment.method", read_only=True)
    provider_reference = serializers.CharField(source="payment.provider_reference", read_only=True)

    class Meta(InvoiceSerializer.Meta):
        fields = [
            *InvoiceSerializer.Meta.fields,
            "company_id",
            "customer_name",
            "method",
            "provider_reference",
        ]
        read_only_fields = fields

    def get_customer_name(self, invoice: Invoice) -> str:
        customer = invoice.customer or {}
        return str(customer.get("legal_name") or customer.get("name") or "")


class AddOnSerializer(serializers.ModelSerializer[AddOn]):
    class Meta:
        model = AddOn
        fields = ["id", "kind", "quantity", "start_date", "end_date"]
        read_only_fields = fields


class ConfirmPaymentSerializer(serializers.Serializer[Any]):
    provider_reference = serializers.CharField(max_length=120, required=False, allow_blank=True)
