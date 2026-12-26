"""Report jobs generated in the background (EF-34 to EF-38)."""

from django.db import models

from common.models import TenantModel


class ReportJob(TenantModel):
    class Kind(models.TextChoices):
        PUNCTUALITY = "punctuality", "Ponctualité (Excel)"
        MONTHLY_SHEET = "monthly_sheet", "Feuille de présence mensuelle (PDF)"
        PAYROLL = "payroll", "Éléments variables de paie (Excel)"
        CHECKINS = "checkins", "Pointages (CSV)"
        BADGES = "badges", "Planche de badges QR (PDF)"
        FULL_EXPORT = "full_export", "Export complet des données (ZIP)"

    class Status(models.TextChoices):
        PENDING = "pending", "En attente"
        RUNNING = "running", "En cours"
        DONE = "done", "Terminé"
        FAILED = "failed", "Échec"

    kind = models.CharField(max_length=20, choices=Kind.choices)
    start = models.DateField(null=True, blank=True)
    end = models.DateField(null=True, blank=True)
    org_unit = models.ForeignKey(
        "organization.OrgUnit", on_delete=models.SET_NULL, null=True, blank=True, related_name="+"
    )
    agent = models.ForeignKey(
        "organization.Agent", on_delete=models.SET_NULL, null=True, blank=True, related_name="+"
    )
    status = models.CharField(max_length=10, choices=Status.choices, default=Status.PENDING)
    progress = models.PositiveSmallIntegerField(default=0)
    file = models.FileField(upload_to="rapports/%Y/%m/", blank=True)
    filename = models.CharField(max_length=200, blank=True)
    error = models.TextField(blank=True)
    requested_by = models.ForeignKey(
        "accounts.User", on_delete=models.SET_NULL, null=True, related_name="+"
    )
    finished_at = models.DateTimeField(null=True, blank=True)
    duration_ms = models.PositiveIntegerField(null=True, blank=True)

    class Meta:
        verbose_name = "rapport"
        ordering = ["-created_at"]


class ReportSchedule(TenantModel):
    """A report e-mailed automatically: every day, a chosen weekday or a chosen day of the month,
    at a chosen hour (company time), covering the period the administrator picks (EF-38)."""

    class Frequency(models.TextChoices):
        DAILY = "daily", "Chaque jour"
        WEEKLY = "weekly", "Chaque semaine"
        MONTHLY = "monthly", "Chaque mois"

    class Period(models.TextChoices):
        PREVIOUS_DAY = "previous_day", "La veille"
        PREVIOUS_WEEK = "previous_week", "La semaine précédente (lundi → dimanche)"
        LAST_7_DAYS = "last_7_days", "Les 7 derniers jours"
        PREVIOUS_MONTH = "previous_month", "Le mois précédent"
        MONTH_TO_DATE = "month_to_date", "Le mois en cours (jusqu'à la veille)"
        LAST_30_DAYS = "last_30_days", "Les 30 derniers jours"

    #: First report of the e-mail. Rows older than ``kinds`` only have this one.
    kind = models.CharField(max_length=20, choices=ReportJob.Kind.choices)
    #: Every report attached to the e-mail; read it through ``report_kinds``.
    kinds = models.JSONField(default=list, db_default=[], blank=True)
    frequency = models.CharField(max_length=10, choices=Frequency.choices)
    #: Weekly: 0 = Monday … 6 = Sunday.
    weekday = models.PositiveSmallIntegerField(default=0)
    #: Monthly: 1 to 28, or 0 for the last day of the month.
    day_of_month = models.PositiveSmallIntegerField(default=1)
    #: Hour of sending, company time (0 to 23).
    hour = models.PositiveSmallIntegerField(default=7)
    period = models.CharField(max_length=16, choices=Period.choices, blank=True)
    recipients = models.JSONField(default=list, help_text="Adresses e-mail")
    is_active = models.BooleanField(default=True)
    last_sent_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        verbose_name = "rapport programmé"
        ordering = ["kind"]

    @property
    def report_kinds(self) -> list[str]:
        return self.kinds or [self.kind]
