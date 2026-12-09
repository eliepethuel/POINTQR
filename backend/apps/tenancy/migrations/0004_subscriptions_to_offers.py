"""Existing subscriptions point at the catalogue, with a copy of its limits (ADR-0017)."""

from django.db import migrations

PLAN_TO_OFFER = {"starter": "starter", "business": "business", "enterprise": "enterprise"}


def forwards(apps, schema_editor):
    Offer = apps.get_model("tenancy", "Offer")
    Subscription = apps.get_model("tenancy", "Subscription")
    offers = {o.code: o for o in Offer.objects.all()}
    for sub in Subscription.objects.all():
        offer = offers[PLAN_TO_OFFER.get(sub.plan, "starter")]
        sub.offer = offer
        # Keep the limits agreed in the contract; add what the old plans did not have.
        sub.max_agents = sub.max_agents if sub.max_agents is not None else offer.max_agents
        sub.max_sites = sub.max_sites if sub.max_sites is not None else offer.max_sites
        sub.max_admins = offer.max_admins
        sub.features = list(offer.features)
        if sub.status == "expired":
            sub.status = "active"  # the dates now decide grace and read only (RG-25)
        sub.save()


class Migration(migrations.Migration):
    dependencies = [("tenancy", "0003_offer_catalogue")]

    operations = [migrations.RunPython(forwards, migrations.RunPython.noop)]
