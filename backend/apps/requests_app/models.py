"""Justifications and correction requests with their approval circuit (EF-29 to EF-32)."""

from django.db import models

from common.models import TenantModel


class Request(TenantModel):
    class Kind(models.TextChoices):
        JUSTIFICATION = "justification", "Justificatif"
        CORRECTION = "correction", "Correction de pointage"
        OVERTIME = "overtime", "Heures supplémentaires"

    class Category(models.TextChoices):
        LATE = "late", "Retard"
        ABSENCE = "absence", "Absence"
        EARLY_LEAVE = "early_leave", "Départ anticipé"
        MISSING_CHECKIN = "missing_checkin", "Oubli de pointage"
        WRONG_CHECKIN = "wrong_checkin", "Pointage erroné"
        OVERTIME = "overtime", "Heures supplémentaires"

    class ReasonCode(models.TextChoices):
        """Ready-made reasons: no diagnosis or private detail needs to be typed (loi 2013-450)."""

        HEALTH = "health", "Raison de santé"
        FAMILY = "family", "Raison familiale"
        TRANSPORT = "transport", "Transport ou circulation"
        MISSION = "mission", "Mission ou déplacement professionnel"
        PAPERWORK = "paperwork", "Démarche administrative"
        FORGOT = "forgot", "Oubli de pointage"
        TECHNICAL = "technical", "Problème technique (téléphone, réseau, borne)"
        WORK = "work", "Travail demandé par la hiérarchie"
        OTHER = "other", "Autre"

    class Status(models.TextChoices):
        PENDING = "pending", "En attente"
        APPROVED = "approved", "Validée"
        REJECTED = "rejected", "Refusée"
        CANCELLED = "cancelled", "Annulée"

    agent = models.ForeignKey(
        "organization.Agent", on_delete=models.CASCADE, related_name="requests"
    )
    kind = models.CharField(max_length=16, choices=Kind.choices)
    category = models.CharField(max_length=20, choices=Category.choices)
    target_date = models.DateField("date concernée")
    #: Correction of an existing check-in (wrong direction/time) — the original is never altered.
    target_checkin = models.ForeignKey(
        "attendance.CheckIn", on_delete=models.PROTECT, null=True, blank=True, related_name="+"
    )
    requested_direction = models.CharField(max_length=16, blank=True)
    requested_time = models.DateTimeField(null=True, blank=True)
    #: Empty only on requests made before the list existed (free text in ``reason``).
    reason_code = models.CharField(
        "motif", max_length=16, choices=ReasonCode.choices, blank=True, default=""
    )
    reason = models.TextField("précisions", blank=True)
    attachment = models.FileField("pièce jointe", upload_to="justificatifs/%Y/%m/", blank=True)
    status = models.CharField(max_length=20, choices=Status.choices, default=Status.PENDING)
    created_by = models.ForeignKey(
        "accounts.User", on_delete=models.SET_NULL, null=True, related_name="+"
    )
    resulting_checkin = models.ForeignKey(
        "attendance.CheckIn", on_delete=models.SET_NULL, null=True, blank=True, related_name="+"
    )

    class Meta:
        verbose_name = "demande"
        ordering = ["-created_at"]
        indexes = [
            models.Index(fields=["company", "status"]),
            models.Index(fields=["company", "agent", "target_date"]),
        ]

    def __str__(self) -> str:
        return f"{self.get_kind_display()} {self.agent} {self.target_date}"

    @property
    def motif(self) -> str:
        """« Raison familiale — mariage de ma sœur », or the old free text."""
        label = self.get_reason_code_display() if self.reason_code else ""
        details = self.reason.strip()
        return " — ".join(part for part in (label, details) if part)


class RequestDecision(TenantModel):
    """One decision by an administrator (single level, RG-22)."""

    request = models.ForeignKey(Request, on_delete=models.CASCADE, related_name="decisions")
    decided_by = models.ForeignKey("accounts.User", on_delete=models.PROTECT, related_name="+")
    approved = models.BooleanField()
    comment = models.TextField(blank=True)

    class Meta:
        verbose_name = "décision"
        ordering = ["created_at"]
