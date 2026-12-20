"""Companies (tenants) and subscriptions — the only tables without row level security."""

import uuid

from django.contrib.postgres.fields import ArrayField
from django.core.validators import MaxValueValidator, MinValueValidator, RegexValidator
from django.db import models


class Company(models.Model):
    class Status(models.TextChoices):
        PENDING = "pending", "En attente"  # self sign-up, e-mail not confirmed yet (EF-50)
        ACTIVE = "active", "Active"
        SUSPENDED = "suspended", "Suspendue"
        ARCHIVED = "archived", "Archivée"  # RG-30: inactive free space, data still readable

    class Size(models.TextChoices):
        XS = "1-10", "1 à 10 personnes"
        S = "11-50", "11 à 50 personnes"
        M = "51-200", "51 à 200 personnes"
        L = "201-500", "201 à 500 personnes"
        XL = "500+", "Plus de 500 personnes"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    legal_name = models.CharField("raison sociale", max_length=200)
    slug = models.SlugField(
        "sous-domaine",
        max_length=63,
        unique=True,
        help_text="ministere-x → ministere-x.pointqr.ci",
    )
    code = models.CharField(
        "code entreprise",
        max_length=12,
        unique=True,
        validators=[RegexValidator(r"^[A-Z0-9]{4,12}$", "4 à 12 lettres majuscules ou chiffres.")],
        help_text="Saisi dans l'application mobile et sur la borne.",
    )
    sector = models.CharField("secteur", max_length=120, blank=True)
    country = models.CharField("pays", max_length=2, default="CI")
    timezone = models.CharField("fuseau horaire", max_length=64, default="Africa/Abidjan")
    contact_name = models.CharField("contact", max_length=120, blank=True)
    contact_email = models.EmailField("e-mail du contact", blank=True)
    contact_phone = models.CharField("téléphone du contact", max_length=32, blank=True)
    logo = models.FileField("logo", upload_to="logos/", blank=True)
    status = models.CharField(max_length=16, choices=Status.choices, default=Status.ACTIVE)
    #: Legacy head-count bracket of the first sign-ups; replaced by ``expected_agents``.
    size = models.CharField("taille", max_length=8, choices=Size.choices, blank=True)
    #: Given at sign-up: how many agents will check in. Picks the recommended offer.
    expected_agents = models.PositiveIntegerField("agents prévus", null=True, blank=True)
    #: « Entreprise » (general offers) or « École » (education offers, per school year).
    offer_range = models.CharField("gamme d'offres", max_length=16, default="general")
    #: Set when the main administrator finishes (or skips) the setup assistant (EF-04).
    setup_completed_at = models.DateTimeField("mise en place terminée le", null=True, blank=True)

    # Settings (all values are defaults the company can change)
    primary_color = models.CharField(max_length=7, default="#7C5CFF")
    highlight_color = models.CharField(max_length=7, default="#D4FF3A")
    default_radius_m = models.PositiveIntegerField(
        "rayon de géorepérage par défaut (m)",
        default=150,
        validators=[MinValueValidator(20), MaxValueValidator(5000)],
    )
    wifi_check_enabled = models.BooleanField("contrôle Wi-Fi", default=False)
    break_checkins_enabled = models.BooleanField("pointage des pauses", default=False)
    #: Two pushes a day to every agent: before arrival, then at the end of the day.
    scan_reminders_enabled = models.BooleanField("rappels de pointage", default=True)
    retention_checkins_years = models.PositiveSmallIntegerField(default=5)
    retention_gps_months = models.PositiveSmallIntegerField(default=12)

    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        verbose_name = "entreprise"
        ordering = ["legal_name"]

    def __str__(self) -> str:
        return self.legal_name

    @property
    def is_active(self) -> bool:
        return self.status == self.Status.ACTIVE

    @property
    def can_sign_in(self) -> bool:
        """Active, or archived (read only, to consult and export the data, RG-30)."""
        return self.status in (self.Status.ACTIVE, self.Status.ARCHIVED)


class Feature(models.TextChoices):
    """Functions that depend on the offer (§11.2). Check-in security never does (§11.3)."""

    FULL_HISTORY = "full_history", "Historique complet (3 mois sinon)"
    EXCEL_IMPORT = "excel_import", "Import Excel des agents"
    FULL_REPORTS = "full_reports", "Rapports de ponctualité, exports PDF et Excel complets"
    MULTISITE = "multisite", "Suivi et rapports multisites"
    SCHEDULED_REPORTS = "scheduled_reports", "Rapports programmés par e-mail"
    BRANDING = "branding", "Logo et couleurs de l'entreprise"
    ADVANCED_STATS = "advanced_stats", "Statistiques consolidées avancées"
    DEPLOYMENT_SUPPORT = "deployment_support", "Accompagnement au déploiement"


class Offer(models.Model):
    """Catalogue of offers, editable from the console without a developer (EF-44, ADR-0017).

    An empty limit means « on contract » (offer Sur mesure). Prices are in FCFA, before tax.
    """

    class Range(models.TextChoices):
        GENERAL = "general", "Générale"
        EDUCATION = "education", "Éducation"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    code = models.SlugField(max_length=40, unique=True)
    name = models.CharField("nom", max_length=80)
    range = models.CharField("gamme", max_length=16, choices=Range.choices, default=Range.GENERAL)
    description = models.CharField(max_length=200, blank=True)
    max_agents = models.PositiveIntegerField("agents actifs", null=True, blank=True)
    max_sites = models.PositiveIntegerField("sites", null=True, blank=True)
    max_admins = models.PositiveIntegerField("administrateurs secondaires", null=True, blank=True)
    monthly_price = models.PositiveIntegerField("prix mensuel HT", null=True, blank=True)
    annual_price = models.PositiveIntegerField(
        "prix annuel HT", null=True, blank=True, help_text="Par année scolaire pour l'Éducation."
    )
    features = ArrayField(
        models.CharField(max_length=32, choices=Feature.choices), default=list, blank=True
    )
    is_free = models.BooleanField("offre gratuite", default=False)
    on_quote = models.BooleanField("sur devis", default=False)
    highlighted = models.BooleanField(
        "mise en avant", default=False, help_text="Affichée d'emblée sur la page des prix."
    )
    published = models.BooleanField("publiée", default=True)
    is_active = models.BooleanField(
        "active", default=True, help_text="Désactivée : plus attribuable."
    )
    display_order = models.PositiveSmallIntegerField("ordre", default=0)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        verbose_name = "offre"
        ordering = ["display_order", "name"]

    def __str__(self) -> str:
        return self.name


class Subscription(models.Model):
    """A company's contract: the offer, and a copy of its limits and functions (ADR-0017)."""

    class Status(models.TextChoices):
        TRIAL = "trial", "Essai"
        ACTIVE = "active", "Actif"
        CANCELLED = "cancelled", "Résilié"

    class Billing(models.TextChoices):
        MONTHLY = "monthly", "Mensuel"
        ANNUAL = "annual", "Annuel"
        SCHOOL_YEAR = "school_year", "Année scolaire"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    company = models.ForeignKey(Company, on_delete=models.CASCADE, related_name="subscriptions")
    offer = models.ForeignKey(Offer, on_delete=models.PROTECT, related_name="subscriptions")
    max_agents = models.PositiveIntegerField(null=True, blank=True)
    max_sites = models.PositiveIntegerField(null=True, blank=True)
    max_admins = models.PositiveIntegerField(null=True, blank=True)
    features = ArrayField(
        models.CharField(max_length=32, choices=Feature.choices), default=list, blank=True
    )
    billing = models.CharField(max_length=16, choices=Billing.choices, default=Billing.MONTHLY)
    start_date = models.DateField()
    end_date = models.DateField(null=True, blank=True, help_text="Vide : sans échéance (Gratuit).")
    trial_ends_on = models.DateField(null=True, blank=True)
    pioneer_discount = models.BooleanField("remise pionnier (−30 %)", default=False)
    # EF-47: a grace granted by the PointQR team, and a temporary extra capacity.
    grace_until = models.DateField("grâce accordée jusqu'au", null=True, blank=True)
    bonus_agents = models.PositiveIntegerField("agents en plus", default=0)
    bonus_sites = models.PositiveIntegerField("sites en plus", default=0)
    bonus_until = models.DateField("capacité temporaire jusqu'au", null=True, blank=True)
    status = models.CharField(max_length=16, choices=Status.choices, default=Status.ACTIVE)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        verbose_name = "abonnement"
        ordering = ["-start_date", "-created_at"]
        constraints = [
            models.CheckConstraint(
                condition=models.Q(end_date__isnull=True)
                | models.Q(end_date__gte=models.F("start_date")),
                name="subscription_dates_ordered",
            )
        ]

    def __str__(self) -> str:
        return f"{self.company} — {self.offer}"


class SubscriptionEvent(models.Model):
    """History of a company's subscription: offer, limits, dates, status, with author (v1.2)."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    company = models.ForeignKey(
        Company, on_delete=models.CASCADE, related_name="subscription_events"
    )
    subscription = models.ForeignKey(
        Subscription, on_delete=models.SET_NULL, null=True, blank=True, related_name="events"
    )
    kind = models.CharField(max_length=40)
    author = models.ForeignKey(
        "accounts.User", on_delete=models.SET_NULL, null=True, blank=True, related_name="+"
    )
    before = models.JSONField(null=True, blank=True)
    after = models.JSONField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True, db_index=True)

    class Meta:
        verbose_name = "événement d'abonnement"
        ordering = ["-created_at"]

    def __str__(self) -> str:
        return f"{self.company} — {self.kind}"


class Signup(models.Model):
    """A self sign-up (EF-50, EF-51, ADR-0018): the e-mail to confirm and the legal acceptance.

    Platform table (no company column for RLS): it is read before the company is active.
    """

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    company = models.OneToOneField(Company, on_delete=models.CASCADE, related_name="signup")
    email = models.EmailField("e-mail de l'administrateur principal", db_index=True)
    token_hash = models.CharField(max_length=64, unique=True)
    expires_at = models.DateTimeField()
    confirmed_at = models.DateTimeField(null=True, blank=True)
    #: ENF-24: versions of the CGU and of the data processing agreement accepted, with proof.
    terms_version = models.CharField("version des CGU", max_length=20)
    dpa_version = models.CharField("version du contrat de traitement", max_length=20)
    accepted_at = models.DateTimeField("acceptées le")
    ip_address = models.GenericIPAddressField(null=True, blank=True)
    user_agent = models.CharField(max_length=255, blank=True)
    created_at = models.DateTimeField(auto_now_add=True, db_index=True)

    class Meta:
        verbose_name = "inscription"
        ordering = ["-created_at"]

    def __str__(self) -> str:
        return f"{self.company} — {self.email}"


class SupportAccess(models.Model):
    """Read-only access of a PointQR team member to a client's space (EF-48, ADR-0020).

    A reason is required, it lasts one hour at most, and it is written to the client's own
    audit log, where the client sees it.
    """

    MAX_MINUTES = 60

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    company = models.ForeignKey(Company, on_delete=models.CASCADE, related_name="support_accesses")
    staff = models.ForeignKey("accounts.User", on_delete=models.PROTECT, related_name="+")
    reason = models.CharField("motif", max_length=300)
    started_at = models.DateTimeField(auto_now_add=True)
    expires_at = models.DateTimeField()
    ended_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        verbose_name = "accès d'assistance"
        ordering = ["-started_at"]

    def __str__(self) -> str:
        return f"{self.staff} → {self.company}"
