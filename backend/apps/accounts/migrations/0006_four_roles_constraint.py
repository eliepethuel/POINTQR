"""Four company roles (ADR-0016): new choices and « one main administrator per company »."""

import django.contrib.postgres.fields
from django.db import migrations, models


class Migration(migrations.Migration):
    """Separate from the data migration: PostgreSQL cannot build the index while row updates
    of the same transaction still have pending trigger events."""

    dependencies = [("accounts", "0005_four_roles")]

    operations = [
        migrations.AlterField(
            model_name="user",
            name="roles",
            field=django.contrib.postgres.fields.ArrayField(
                base_field=models.CharField(
                    choices=[
                        ("owner", "Administrateur principal"),
                        ("admin", "Administrateur secondaire"),
                        ("agent", "Agent"),
                    ],
                    max_length=32,
                ),
                blank=True,
                default=list,
                size=None,
            ),
        ),
        migrations.AddConstraint(
            model_name="user",
            constraint=models.UniqueConstraint(
                condition=models.Q(("roles__contains", ["owner"])),
                fields=("company",),
                name="one_owner_per_company",
            ),
        ),
    ]
