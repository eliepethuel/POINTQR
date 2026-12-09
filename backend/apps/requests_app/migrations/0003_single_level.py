"""Single-level validation by an administrator (RG-22, ADR-0016)."""

from django.db import migrations, models


def forwards(apps, schema_editor):
    with schema_editor.connection.cursor() as cursor:
        cursor.execute("SELECT id FROM tenancy_company")
        for (company,) in cursor.fetchall():
            cursor.execute("SELECT set_config('app.current_tenant', %s, true)", [str(company)])
            cursor.execute(
                "UPDATE requests_app_request SET status = 'pending' "
                "WHERE company_id = %s AND status IN ('pending_manager', 'pending_hr')",
                [company],
            )
        cursor.execute("SELECT set_config('app.current_tenant', '', true)")


class Migration(migrations.Migration):
    dependencies = [
        ("requests_app", "0002_rls"),
        ("tenancy", "0001_initial"),
    ]

    operations = [
        migrations.RunPython(forwards, migrations.RunPython.noop),
        migrations.RemoveField(model_name="requestdecision", name="level"),
        migrations.AlterField(
            model_name="request",
            name="status",
            field=models.CharField(
                choices=[
                    ("pending", "En attente"),
                    ("approved", "Validée"),
                    ("rejected", "Refusée"),
                    ("cancelled", "Annulée"),
                ],
                default="pending",
                max_length=20,
            ),
        ),
    ]
