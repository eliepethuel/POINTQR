"""Companies created before the self sign-up were set up by the PointQR team (ADR-0018)."""

from django.db import migrations
from django.db.models import F


def forwards(apps, schema_editor):
    Company = apps.get_model("tenancy", "Company")
    Company.objects.filter(setup_completed_at__isnull=True).update(setup_completed_at=F("created_at"))


class Migration(migrations.Migration):
    dependencies = [("tenancy", "0006_self_signup")]

    operations = [migrations.RunPython(forwards, migrations.RunPython.noop)]
