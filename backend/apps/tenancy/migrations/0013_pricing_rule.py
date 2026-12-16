from django.db import migrations

# Rule decided on 2026-12-16: monthly = agents × 1,000 − 100 FCFA HT; annual = 10 months
# (2 months free); Éducation = annual − 30 %, rounded up to the thousand, minus 100.
PRICES = {
    "starter": (24900, 249000),
    "equipe": (49900, 499000),
    "business": (99900, 999000),
    "business-plus": (249900, 2499000),
    "enterprise": (499900, 4999000),
    "starter-education": (None, 174900),
    "equipe-education": (None, 349900),
    "business-education": (None, 699900),
    "business-plus-education": (None, 1749900),
    "enterprise-education": (None, 3499900),
}

# What was online before (prices partly edited by hand from the platform).
PREVIOUS = {
    "starter": (24900, 249000),
    "equipe": (49900, 499000),
    "business": (99900, 999000),
    "business-plus": (249900, 2998800),
    "enterprise": (449900, 4499000),
    "starter-education": (None, 174900),
    "equipe-education": (None, 349900),
    "business-education": (None, 629900),
    "business-plus-education": (None, 1399900),
    "enterprise-education": (None, 2449900),
}


def _apply(grid):
    def run(apps, schema_editor):
        Offer = apps.get_model("tenancy", "Offer")
        for code, (monthly, annual) in grid.items():
            Offer.objects.filter(code=code).update(monthly_price=monthly, annual_price=annual)

    return run


class Migration(migrations.Migration):
    """One rule for every price. Running subscriptions keep their period; new orders use these."""

    dependencies = [("tenancy", "0012_company_expected_agents")]

    operations = [migrations.RunPython(_apply(PRICES), _apply(PREVIOUS))]
