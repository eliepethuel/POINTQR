"""Subscription bound to an offer, trial/active/cancelled statuses, history (ADR-0017)."""

import uuid

import django.db.models.deletion
from django.conf import settings
from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [
        ("tenancy", "0004_subscriptions_to_offers"),
        ("accounts", "0006_four_roles_constraint"),
    ]

    operations = [
        migrations.RemoveField(model_name="subscription", name="plan"),
        migrations.RemoveField(model_name="subscription", name="max_kiosks"),  # unlimited (§11.1)
        migrations.AlterField(
            model_name="subscription",
            name="offer",
            field=models.ForeignKey(
                on_delete=django.db.models.deletion.PROTECT,
                related_name="subscriptions",
                to="tenancy.offer",
            ),
        ),
        migrations.AlterField(
            model_name="subscription",
            name="status",
            field=models.CharField(
                choices=[("trial", "Essai"), ("active", "Actif"), ("cancelled", "Résilié")],
                default="active",
                max_length=16,
            ),
        ),
        migrations.RemoveConstraint(model_name="subscription", name="subscription_dates_ordered"),
        migrations.AddConstraint(
            model_name="subscription",
            constraint=models.CheckConstraint(
                condition=models.Q(("end_date__isnull", True))
                | models.Q(("end_date__gte", models.F("start_date"))),
                name="subscription_dates_ordered",
            ),
        ),
        migrations.AlterModelOptions(
            name="subscription",
            options={"ordering": ["-start_date", "-created_at"], "verbose_name": "abonnement"},
        ),
        migrations.CreateModel(
            name="SubscriptionEvent",
            fields=[
                (
                    "id",
                    models.UUIDField(
                        default=uuid.uuid4, editable=False, primary_key=True, serialize=False
                    ),
                ),
                ("kind", models.CharField(max_length=40)),
                ("before", models.JSONField(blank=True, null=True)),
                ("after", models.JSONField(blank=True, null=True)),
                ("created_at", models.DateTimeField(auto_now_add=True, db_index=True)),
                (
                    "author",
                    models.ForeignKey(
                        blank=True,
                        null=True,
                        on_delete=django.db.models.deletion.SET_NULL,
                        related_name="+",
                        to=settings.AUTH_USER_MODEL,
                    ),
                ),
                (
                    "company",
                    models.ForeignKey(
                        on_delete=django.db.models.deletion.CASCADE,
                        related_name="subscription_events",
                        to="tenancy.company",
                    ),
                ),
                (
                    "subscription",
                    models.ForeignKey(
                        blank=True,
                        null=True,
                        on_delete=django.db.models.deletion.SET_NULL,
                        related_name="events",
                        to="tenancy.subscription",
                    ),
                ),
            ],
            options={"verbose_name": "événement d'abonnement", "ordering": ["-created_at"]},
        ),
    ]
