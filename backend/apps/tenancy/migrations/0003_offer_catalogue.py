"""Offer catalogue (EF-44, ADR-0017) loaded with the grid of the specification (§11)."""

import uuid

import django.contrib.postgres.fields
from django.db import migrations, models

FEATURES = [
    ("full_history", "Historique complet (3 mois sinon)"),
    ("excel_import", "Import Excel des agents"),
    ("full_reports", "Rapports de ponctualité, exports PDF et Excel complets"),
    ("multisite", "Suivi et rapports multisites"),
    ("scheduled_reports", "Rapports programmés par e-mail"),
    ("branding", "Logo et couleurs de l'entreprise"),
    ("advanced_stats", "Statistiques consolidées avancées"),
    ("deployment_support", "Accompagnement au déploiement"),
]
STARTER = ["full_history", "excel_import", "full_reports"]
EQUIPE = [*STARTER, "multisite"]
BUSINESS = [*EQUIPE, "scheduled_reports", "branding"]
BUSINESS_PLUS = [*BUSINESS, "advanced_stats"]
ENTERPRISE = [*BUSINESS_PLUS, "deployment_support"]

# code, name, range, agents, sites, admins, monthly, annual, features, free, quote, highlighted
GRID = [
    ("gratuit", "Gratuit", "general", 5, 1, 0, 0, 0, [], True, False, True),
    ("starter", "Starter", "general", 25, 2, 1, 9900, 99000, STARTER, False, False, True),
    ("equipe", "Équipe", "general", 50, 3, 2, 14900, 149000, EQUIPE, False, False, False),
    ("business", "Business", "general", 100, 5, 3, 24900, 249000, BUSINESS, False, False, True),
    ("business-plus", "Business Plus", "general", 250, 12, 5, 44900, 449000, BUSINESS_PLUS, False, False, False),
    ("enterprise", "Enterprise", "general", 500, 25, 10, 69900, 699000, ENTERPRISE, False, False, True),
    ("sur-mesure", "Sur mesure", "general", None, None, None, None, None, ENTERPRISE, False, True, False),
    # Gamme Éducation: staff only, never pupils; price per school year (§11.4).
    ("starter-education", "Starter Éducation", "education", 25, 2, 1, None, 70000, STARTER, False, False, True),
    ("equipe-education", "Équipe Éducation", "education", 50, 3, 2, None, 105000, EQUIPE, False, False, True),
    ("business-education", "Business Éducation", "education", 100, 5, 3, None, 175000, BUSINESS, False, False, True),
    ("business-plus-education", "Business Plus Éducation", "education", 250, 12, 5, None, 315000, BUSINESS_PLUS, False, False, False),
    ("enterprise-education", "Enterprise Éducation", "education", 500, 25, 10, None, 490000, ENTERPRISE, False, False, False),
    ("ecoles-publiques", "Écoles publiques", "education", None, None, None, None, None, ENTERPRISE, False, True, False),
]


def load_grid(apps, schema_editor):
    Offer = apps.get_model("tenancy", "Offer")
    for order, row in enumerate(GRID):
        code, name, rng, agents, sites, admins, monthly, annual, feats, free, quote, high = row
        Offer.objects.update_or_create(
            code=code,
            defaults={
                "name": name,
                "range": rng,
                "max_agents": agents,
                "max_sites": sites,
                "max_admins": admins,
                "monthly_price": monthly,
                "annual_price": annual,
                "features": feats,
                "is_free": free,
                "on_quote": quote,
                "highlighted": high,
                "display_order": order,
            },
        )


def nullable_int(label: str = "", **kwargs):
    if label:
        kwargs["verbose_name"] = label
    return models.PositiveIntegerField(blank=True, null=True, **kwargs)


class Migration(migrations.Migration):
    dependencies = [("tenancy", "0002_remove_approval_levels")]

    operations = [
        migrations.CreateModel(
            name="Offer",
            fields=[
                ("id", models.UUIDField(default=uuid.uuid4, editable=False, primary_key=True, serialize=False)),
                ("code", models.SlugField(max_length=40, unique=True)),
                ("name", models.CharField(max_length=80, verbose_name="nom")),
                (
                    "range",
                    models.CharField(
                        choices=[("general", "Générale"), ("education", "Éducation")],
                        default="general",
                        max_length=16,
                        verbose_name="gamme",
                    ),
                ),
                ("description", models.CharField(blank=True, max_length=200)),
                ("max_agents", nullable_int("agents actifs")),
                ("max_sites", nullable_int("sites")),
                ("max_admins", nullable_int("administrateurs secondaires")),
                ("monthly_price", nullable_int("prix mensuel HT")),
                ("annual_price", nullable_int("prix annuel HT", help_text="Par année scolaire pour l'Éducation.")),
                (
                    "features",
                    django.contrib.postgres.fields.ArrayField(
                        base_field=models.CharField(choices=FEATURES, max_length=32),
                        blank=True,
                        default=list,
                        size=None,
                    ),
                ),
                ("is_free", models.BooleanField(default=False, verbose_name="offre gratuite")),
                ("on_quote", models.BooleanField(default=False, verbose_name="sur devis")),
                (
                    "highlighted",
                    models.BooleanField(
                        default=False,
                        help_text="Affichée d'emblée sur la page des prix.",
                        verbose_name="mise en avant",
                    ),
                ),
                ("published", models.BooleanField(default=True, verbose_name="publiée")),
                (
                    "is_active",
                    models.BooleanField(
                        default=True, help_text="Désactivée : plus attribuable.", verbose_name="active"
                    ),
                ),
                ("display_order", models.PositiveSmallIntegerField(default=0, verbose_name="ordre")),
                ("created_at", models.DateTimeField(auto_now_add=True)),
                ("updated_at", models.DateTimeField(auto_now=True)),
            ],
            options={"verbose_name": "offre", "ordering": ["display_order", "name"]},
        ),
        migrations.RunPython(load_grid, migrations.RunPython.noop),
        migrations.AddField(
            model_name="subscription",
            name="offer",
            field=models.ForeignKey(
                null=True,
                on_delete=models.deletion.PROTECT,
                related_name="subscriptions",
                to="tenancy.offer",
            ),
        ),
        migrations.AddField(model_name="subscription", name="max_admins", field=nullable_int()),
        migrations.AddField(
            model_name="subscription",
            name="features",
            field=django.contrib.postgres.fields.ArrayField(
                base_field=models.CharField(choices=FEATURES, max_length=32),
                blank=True,
                default=list,
                size=None,
            ),
        ),
        migrations.AddField(
            model_name="subscription",
            name="billing",
            field=models.CharField(
                choices=[
                    ("monthly", "Mensuel"),
                    ("annual", "Annuel"),
                    ("school_year", "Année scolaire"),
                ],
                default="monthly",
                max_length=16,
            ),
        ),
        migrations.AddField(
            model_name="subscription", name="trial_ends_on", field=models.DateField(blank=True, null=True)
        ),
        migrations.AddField(
            model_name="subscription",
            name="pioneer_discount",
            field=models.BooleanField(default=False, verbose_name="remise pionnier (−30 %)"),
        ),
        migrations.AlterField(model_name="subscription", name="max_agents", field=nullable_int()),
        migrations.AlterField(model_name="subscription", name="max_sites", field=nullable_int()),
        migrations.AlterField(
            model_name="subscription",
            name="end_date",
            field=models.DateField(blank=True, help_text="Vide : sans échéance (Gratuit).", null=True),
        ),
    ]
