"""Payments, invoices and add-ons (EF-61 to EF-63, RG-28, RG-31, ADR-0021).

Platform tables, like ``Subscription``: the company column is filtered by the views (a client
only sees its own rows) and the PointQR Finance team reads them all.
"""

import uuid

from django.db import models


class Payment(models.Model):
    class Kind(models.TextChoices):
        SUBSCRIPTION = "subscription", "Abonnement"
        EXTRA_SITE = "extra_site", "Site supplémentaire"
        EXTRA_AGENT = "extra_agent", "Agent supplémentaire"

    class Method(models.TextChoices):
        TRANSFER = "transfer", "Virement"
        WAVE = "wave", "Wave"
        ORANGE_MONEY = "orange_money", "Orange Money"
        MTN_MOMO = "mtn_momo", "MTN MoMo"
        MOOV_MONEY = "moov_money", "Moov Money"
        DJAMO = "djamo", "Djamo"

    class Status(models.TextChoices):
        PENDING = "pending", "En attente"
        PAID = "paid", "Payé"
        FAILED = "failed", "Échoué"
        CANCELLED = "cancelled", "Annulé"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    #: Empty once the company is deleted: paid orders and invoices are kept (accounting).
    company = models.ForeignKey(
        "tenancy.Company", on_delete=models.PROTECT, null=True, related_name="payments"
    )
    #: Shown to the client: the label of a transfer, the order of a Mobile Money payment.
    reference = models.CharField("référence", max_length=24, unique=True)
    kind = models.CharField(max_length=16, choices=Kind.choices)
    offer = models.ForeignKey(
        "tenancy.Offer", on_delete=models.PROTECT, null=True, blank=True, related_name="+"
    )
    billing = models.CharField(max_length=16, blank=True)
    months = models.PositiveSmallIntegerField("mois", default=1)
    quantity = models.PositiveSmallIntegerField("quantité", default=1)
    amount_ht = models.PositiveIntegerField("montant HT")
    discount = models.PositiveIntegerField("remise", default=0)
    vat_rate = models.DecimalField("taux de TVA", max_digits=4, decimal_places=2)
    vat = models.PositiveIntegerField("TVA")
    amount_ttc = models.PositiveIntegerField("montant TTC")
    method = models.CharField(max_length=16, choices=Method.choices)
    provider_reference = models.CharField(max_length=120, blank=True)
    status = models.CharField(max_length=12, choices=Status.choices, default=Status.PENDING)
    created_by = models.ForeignKey(
        "accounts.User", on_delete=models.SET_NULL, null=True, blank=True, related_name="+"
    )
    confirmed_by = models.ForeignKey(
        "accounts.User", on_delete=models.SET_NULL, null=True, blank=True, related_name="+"
    )
    created_at = models.DateTimeField(auto_now_add=True, db_index=True)
    paid_at = models.DateTimeField(null=True, blank=True)
    promo_code = models.ForeignKey(
        "PromoCode", on_delete=models.PROTECT, null=True, blank=True, related_name="payments"
    )

    class Meta:
        verbose_name = "paiement"
        ordering = ["-created_at"]

    def __str__(self) -> str:
        return self.reference


class Invoice(models.Model):
    """Legal invoice in FCFA, HT + VAT = TTC (EF-62, RG-31); numbers never reused."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    #: Empty once the company is deleted; ``customer`` still names the client.
    company = models.ForeignKey(
        "tenancy.Company", on_delete=models.PROTECT, null=True, related_name="invoices"
    )
    payment = models.OneToOneField(Payment, on_delete=models.PROTECT, related_name="invoice")
    number = models.CharField("numéro", max_length=24, unique=True)
    period_start = models.DateField()
    period_end = models.DateField()
    label = models.CharField("désignation", max_length=200)
    #: Client as it was on the day of the invoice (name, code, contact).
    customer = models.JSONField()
    amount_ht = models.PositiveIntegerField()
    discount = models.PositiveIntegerField(default=0)
    vat_rate = models.DecimalField(max_digits=4, decimal_places=2)
    vat = models.PositiveIntegerField()
    amount_ttc = models.PositiveIntegerField()
    issued_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        verbose_name = "facture"
        ordering = ["-issued_at"]

    def __str__(self) -> str:
        return self.number


class InvoiceSequence(models.Model):
    """One counter per year, locked while numbering: no gap, no duplicate."""

    year = models.PositiveSmallIntegerField(primary_key=True)
    last = models.PositiveIntegerField(default=0)

    def __str__(self) -> str:
        return f"{self.year} : {self.last}"


class AddOn(models.Model):
    """A paid complement to the subscription, valid for a period (EF-63)."""

    class Kind(models.TextChoices):
        EXTRA_SITE = "extra_site", "Site supplémentaire"
        EXTRA_AGENT = "extra_agent", "Agent supplémentaire"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    company = models.ForeignKey("tenancy.Company", on_delete=models.CASCADE, related_name="addons")
    kind = models.CharField(max_length=16, choices=Kind.choices)
    quantity = models.PositiveSmallIntegerField(default=1)
    start_date = models.DateField()
    end_date = models.DateField()
    payment = models.OneToOneField(
        Payment, on_delete=models.PROTECT, null=True, blank=True, related_name="addon"
    )
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        verbose_name = "complément d'abonnement"
        ordering = ["-start_date"]

    def __str__(self) -> str:
        return f"{self.quantity} × {self.get_kind_display()} jusqu'au {self.end_date}"


class Partner(models.Model):
    """A business partner who brings clients, paid a commission on what they pay."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    name = models.CharField("nom", max_length=150)
    contact_name = models.CharField("contact", max_length=120, blank=True)
    email = models.EmailField(blank=True)
    phone = models.CharField(max_length=32, blank=True)
    commission_percent = models.DecimalField(
        "commission (%)", max_digits=5, decimal_places=2, default=0
    )
    is_active = models.BooleanField(default=True)
    notes = models.CharField(max_length=500, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        verbose_name = "partenaire"
        ordering = ["name"]

    def __str__(self) -> str:
        return self.name


class PromoCode(models.Model):
    """A discount code on subscriptions, possibly a partner's (commission on its payments)."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    code = models.CharField(max_length=32, unique=True)
    description = models.CharField(max_length=200, blank=True)
    percent = models.PositiveSmallIntegerField("remise (%)")
    valid_from = models.DateField(null=True, blank=True)
    valid_until = models.DateField(null=True, blank=True)
    max_uses = models.PositiveIntegerField("utilisations maximum", null=True, blank=True)
    uses = models.PositiveIntegerField("utilisations", default=0)
    #: Offer codes it applies to; empty = every paid offer.
    offers = models.JSONField(default=list, blank=True)
    partner = models.ForeignKey(
        Partner, on_delete=models.PROTECT, null=True, blank=True, related_name="codes"
    )
    is_active = models.BooleanField(default=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        verbose_name = "code promotionnel"
        ordering = ["-created_at"]

    def __str__(self) -> str:
        return self.code


class WebhookEvent(models.Model):
    """Every call received from the payment aggregator, whatever became of it."""

    class Outcome(models.TextChoices):
        PROCESSED = "processed", "Traité"
        IGNORED = "ignored", "Ignoré"
        REJECTED = "rejected", "Refusé (signature ou contenu)"
        UNKNOWN = "unknown", "Paiement inconnu"
        ERROR = "error", "Erreur"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    provider = models.CharField(max_length=20)
    outcome = models.CharField(max_length=10, choices=Outcome.choices)
    status = models.CharField("statut annoncé", max_length=20, blank=True)
    reference = models.CharField(max_length=120, blank=True)
    payment = models.ForeignKey(
        Payment, on_delete=models.SET_NULL, null=True, blank=True, related_name="webhooks"
    )
    detail = models.CharField(max_length=300, blank=True)
    received_at = models.DateTimeField(auto_now_add=True, db_index=True)

    class Meta:
        verbose_name = "appel du prestataire"
        ordering = ["-received_at"]

    def __str__(self) -> str:
        return f"{self.provider} {self.outcome} {self.received_at:%Y-%m-%d %H:%M}"
