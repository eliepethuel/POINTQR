"""PointQR Control Center: what the PointQR team runs the platform with.

Platform tables, like ``Payment`` and ``Subscription``: rows that concern a company carry its
id and the views filter on it (a company only ever sees its own tickets); the team reads them
all. Nothing here holds attendance data.
"""

import uuid

from django.db import models


class AlertState(models.Model):
    """Follow-up of a Control Center alert: new, being handled, resolved or ignored.

    Alerts are computed live; ``fingerprint`` is their text when the status was set: when the
    situation changes (another payment failed), the alert is new again.
    """

    class Status(models.TextChoices):
        NEW = "new", "Nouvelle"
        IN_PROGRESS = "in_progress", "En cours de traitement"
        RESOLVED = "resolved", "Résolue"
        IGNORED = "ignored", "Ignorée"

    key = models.CharField(max_length=64, primary_key=True)
    fingerprint = models.CharField(max_length=300)
    status = models.CharField(max_length=16, choices=Status.choices, default=Status.NEW)
    note = models.CharField(max_length=500, blank=True)
    updated_by = models.ForeignKey(
        "accounts.User", on_delete=models.SET_NULL, null=True, blank=True, related_name="+"
    )
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        verbose_name = "suivi d'alerte"

    def __str__(self) -> str:
        return f"{self.key} — {self.status}"


class AlertEvent(models.Model):
    """History of the alerts: each status given by the team, with its note."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    key = models.CharField(max_length=64, db_index=True)
    title = models.CharField(max_length=300)
    status = models.CharField(max_length=16, choices=AlertState.Status.choices)
    note = models.CharField(max_length=500, blank=True)
    actor_label = models.CharField(max_length=200)
    created_at = models.DateTimeField(auto_now_add=True, db_index=True)

    class Meta:
        verbose_name = "historique d'alerte"
        ordering = ["-created_at"]

    def __str__(self) -> str:
        return f"{self.key} — {self.status}"


class TicketSequence(models.Model):
    """One counter for every ticket: TKT-00001, TKT-00002… never reused."""

    id = models.PositiveSmallIntegerField(primary_key=True, default=1)
    last = models.PositiveIntegerField(default=0)

    def __str__(self) -> str:
        return f"TKT-{self.last:05d}"


class SupportTicket(models.Model):
    class Category(models.TextChoices):
        LOGIN = "login", "Problème de connexion"
        CHECKIN = "checkin", "Problème de pointage QR"
        BILLING = "billing", "Erreur de facturation"
        PAYMENT = "payment", "Problème de paiement"
        SETUP = "setup", "Problème de configuration"
        PLAN = "plan", "Changement d'abonnement"
        TECHNICAL = "technical", "Problème technique"
        SUGGESTION = "suggestion", "Suggestion d'amélioration"

    class Priority(models.TextChoices):
        NORMAL = "normal", "Normale"
        HIGH = "high", "Élevée"
        CRITICAL = "critical", "Critique"

    class Status(models.TextChoices):
        OPEN = "open", "Ouvert"
        IN_PROGRESS = "in_progress", "En cours"
        WAITING = "waiting", "En attente du client"
        RESOLVED = "resolved", "Résolu"
        CLOSED = "closed", "Fermé"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    reference = models.CharField(max_length=16, unique=True)
    company = models.ForeignKey(
        "tenancy.Company", on_delete=models.CASCADE, related_name="support_tickets"
    )
    created_by = models.ForeignKey(
        "accounts.User", on_delete=models.SET_NULL, null=True, related_name="+"
    )
    requester_label = models.CharField(max_length=200)
    subject = models.CharField("sujet", max_length=200)
    category = models.CharField(max_length=16, choices=Category.choices)
    priority = models.CharField(max_length=10, choices=Priority.choices, default=Priority.NORMAL)
    status = models.CharField(max_length=12, choices=Status.choices, default=Status.OPEN)
    assigned_to = models.ForeignKey(
        "accounts.User", on_delete=models.SET_NULL, null=True, blank=True, related_name="+"
    )
    created_at = models.DateTimeField(auto_now_add=True, db_index=True)
    updated_at = models.DateTimeField(auto_now=True)
    first_response_at = models.DateTimeField(null=True, blank=True)
    resolved_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        verbose_name = "ticket de support"
        ordering = ["-created_at"]

    def __str__(self) -> str:
        return f"{self.reference} — {self.subject}"


class TicketMessage(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    ticket = models.ForeignKey(SupportTicket, on_delete=models.CASCADE, related_name="messages")
    author = models.ForeignKey(
        "accounts.User", on_delete=models.SET_NULL, null=True, related_name="+"
    )
    author_label = models.CharField(max_length=200)
    from_team = models.BooleanField(default=False)
    #: A note of the PointQR team, never shown to the company.
    internal = models.BooleanField(default=False)
    body = models.TextField(max_length=5000)
    attachment = models.FileField(upload_to="support/", blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        verbose_name = "message de ticket"
        ordering = ["created_at"]

    def __str__(self) -> str:
        return f"{self.ticket_id} — {self.author_label}"


class Announcement(models.Model):
    """A message of the PointQR team to the companies: in the app, by e-mail, as a banner."""

    class Audience(models.TextChoices):
        ALL = "all", "Toutes les entreprises"
        FREE = "free", "Entreprises gratuites"
        PAYING = "paying", "Entreprises payantes"
        OFFER = "offer", "Une offre"
        SECTOR = "sector", "Un secteur"
        EXPIRING = "expiring", "Abonnement expirant sous 30 jours"

    class Level(models.TextChoices):
        INFO = "info", "Information"
        MAINTENANCE = "maintenance", "Maintenance"
        UPDATE = "update", "Mise à jour"
        COMMERCIAL = "commercial", "Annonce commerciale"
        BILLING = "billing", "Rappel de facturation"
        SECURITY = "security", "Alerte de sécurité"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    title = models.CharField("titre", max_length=200)
    body = models.TextField("message", max_length=4000)
    level = models.CharField(max_length=12, choices=Level.choices, default=Level.INFO)
    audience = models.CharField(max_length=10, choices=Audience.choices, default=Audience.ALL)
    #: The offer code or the sector, for those audiences.
    audience_value = models.CharField(max_length=120, blank=True)
    in_app = models.BooleanField(default=True)
    by_email = models.BooleanField(default=False)
    #: Shown at the top of the application until ``banner_until``.
    banner = models.BooleanField(default=False)
    banner_until = models.DateTimeField(null=True, blank=True)
    created_by = models.ForeignKey(
        "accounts.User", on_delete=models.SET_NULL, null=True, related_name="+"
    )
    created_at = models.DateTimeField(auto_now_add=True, db_index=True)
    sent_at = models.DateTimeField(null=True, blank=True)
    companies_reached = models.PositiveIntegerField(default=0)
    recipients = models.PositiveIntegerField(default=0)
    #: Ids of the companies reached (banner targeting).
    company_ids = models.JSONField(default=list, blank=True)

    class Meta:
        verbose_name = "annonce"
        ordering = ["-created_at"]

    def __str__(self) -> str:
        return self.title


class SiteContent(models.Model):
    """A block of the public site the team edits: a draft, then published (CMS)."""

    key = models.CharField(max_length=40, primary_key=True)
    draft = models.JSONField(default=dict, blank=True)
    published = models.JSONField(default=dict, blank=True)
    published_at = models.DateTimeField(null=True, blank=True)
    updated_by = models.ForeignKey(
        "accounts.User", on_delete=models.SET_NULL, null=True, blank=True, related_name="+"
    )
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        verbose_name = "contenu du site"

    def __str__(self) -> str:
        return self.key


class PlatformSettings(models.Model):
    """The platform-wide settings (one row): sign-up, maintenance, automations, backups."""

    id = models.PositiveSmallIntegerField(primary_key=True, default=1)
    signup_open = models.BooleanField("inscriptions ouvertes", default=True)
    maintenance_mode = models.BooleanField("mode maintenance", default=False)
    maintenance_message = models.CharField(max_length=300, blank=True)
    #: Days before the end date at which the administrators are reminded.
    renewal_reminder_days = models.JSONField(default=list, blank=True)
    #: Days of grace after the end date before read-only (RG-25).
    grace_days = models.PositiveSmallIntegerField(default=15)
    #: Remind the company again after a failed payment.
    failed_payment_reminder = models.BooleanField(default=True)
    last_restore_test_at = models.DateField(null=True, blank=True)
    last_restore_test_note = models.CharField(max_length=300, blank=True)
    updated_by = models.ForeignKey(
        "accounts.User", on_delete=models.SET_NULL, null=True, blank=True, related_name="+"
    )
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        verbose_name = "réglages de la plateforme"

    def __str__(self) -> str:
        return "Réglages de la plateforme"

    @classmethod
    def load(cls) -> "PlatformSettings":
        obj, _ = cls.objects.get_or_create(id=1, defaults={"renewal_reminder_days": [30, 7]})
        return obj
