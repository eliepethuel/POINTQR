from django.db import migrations

# code: (monthly HT, annual HT). Annual = 10 months; Éducation = −30 % of the annual price, per
# school year. Decided on 2026-12-12: ~1,000 FCFA per agent per month, decreasing from 100 agents.
PRICES = {
    "starter": (24900, 249000),
    "equipe": (49900, 499000),
    "business": (89900, 899000),
    "business-plus": (199900, 1999000),
    "enterprise": (349900, 3499000),
    "starter-education": (None, 174900),
    "equipe-education": (None, 349900),
    "business-education": (None, 629900),
    "business-plus-education": (None, 1399900),
    "enterprise-education": (None, 2449900),
}

PREVIOUS = {
    "starter": (9900, 99000),
    "equipe": (14900, 149000),
    "business": (24900, 249000),
    "business-plus": (44900, 449000),
    "enterprise": (69900, 699000),
    "starter-education": (None, 70000),
    "equipe-education": (None, 105000),
    "business-education": (None, 175000),
    "business-plus-education": (None, 315000),
    "enterprise-education": (None, 490000),
}


def _apply(grid):
    def run(apps, schema_editor):
        Offer = apps.get_model("tenancy", "Offer")
        for code, (monthly, annual) in grid.items():
            Offer.objects.filter(code=code).update(monthly_price=monthly, annual_price=annual)

    return run


class Migration(migrations.Migration):
    """New price grid. Running subscriptions keep their period; new orders use these prices."""

    dependencies = [("tenancy", "0010_company_purge_guard")]

    operations = [migrations.RunPython(_apply(PRICES), _apply(PREVIOUS))]
