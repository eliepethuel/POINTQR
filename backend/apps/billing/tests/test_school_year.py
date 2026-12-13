"""Éducation range: paid per school year, September to August, prorated during the year."""

from datetime import date

import pytest
import time_machine

from apps.accounts.models import Role
from apps.billing.school_year import period_from, price
from apps.tenancy import lifecycle
from apps.tenancy.models import Offer
from conftest import client_for
from tests import factories


@pytest.mark.parametrize(
    ("start", "end", "teaching"),
    [
        (date(2026, 9, 1), date(2027, 8, 31), 10),  # rentrée: the whole year
        (date(2026, 11, 15), date(2027, 8, 31), 8),  # November to June
        (date(2027, 3, 4), date(2027, 8, 31), 4),  # March, April, May, June
        (date(2027, 5, 20), date(2027, 8, 31), 2),
        (date(2027, 6, 10), date(2028, 8, 31), 10),  # June on: the coming year
        (date(2027, 8, 25), date(2028, 8, 31), 10),
    ],
)
def test_the_school_year_ends_on_the_31st_of_august(start, end, teaching):
    year = period_from(start)
    assert (year.end, year.teaching_months) == (end, teaching)


def test_the_price_follows_the_teaching_months_left():
    assert price(349900, period_from(date(2026, 9, 1))) == 349900
    assert price(349900, period_from(date(2027, 3, 4))) == 140000  # 4/10, rounded to 100
    assert price(349900, period_from(date(2027, 7, 1))) == 349900


@pytest.mark.django_db
def test_a_school_starting_in_march_pays_four_tenths_until_august():
    school = factories.CompanyFactory(code="LYCEE", slug="lycee", subscription="gratuit")
    owner_user = factories.make_user(school, Role.OWNER)
    with time_machine.travel(date(2027, 3, 4), tick=False):
        q = (
            client_for(owner_user)
            .post(
                "/api/v1/billing/quote/",
                {"kind": "subscription", "offer": "equipe-education"},
                format="json",
            )
            .json()
        )
    assert q["amount_ht"] == 140000, q
    assert "2026-2027" in q["designation"] and "4 mois de cours sur 10" in q["designation"]


@pytest.mark.django_db
def test_a_paid_school_year_ends_on_the_31st_of_august():
    school = factories.CompanyFactory(code="COLLEGE", slug="college", subscription="gratuit")
    owner_user = factories.make_user(school, Role.OWNER)
    staff = factories.make_user(None, username="finance-ecoles")
    from apps.accounts.models import User
    from apps.tenancy.context import tenant_context

    with tenant_context(None, platform=True):
        User.objects.filter(id=staff.id).update(platform_role="finance")
        staff.refresh_from_db()
    with time_machine.travel(date(2026, 10, 5), tick=False):
        owner, finance = client_for(owner_user), client_for(staff)
        res = owner.post(
            "/api/v1/billing/payments/order/",
            {"kind": "subscription", "offer": "equipe-education", "method": "transfer"},
            format="json",
        )
        assert res.status_code == 201, res.content
        payment = res.json()["payment"]
        assert payment["amount_ht"] == round(349900 * 9 / 10, -2)  # October to June
        confirmed = finance.post(f"/api/v1/platform/payments/{payment['id']}/confirm/")
        assert confirmed.status_code == 200, confirmed.content
    sub = lifecycle.current_subscription(school)
    assert sub.offer.code == "equipe-education"
    assert (sub.start_date, sub.end_date) == (date(2026, 10, 5), date(2027, 8, 31))

    # Renewing in May buys the next whole school year, from 1 September.
    with time_machine.travel(date(2027, 5, 15), tick=False):
        q = (
            client_for(owner_user)
            .post(
                "/api/v1/billing/quote/",
                {"kind": "subscription", "offer": "equipe-education"},
                format="json",
            )
            .json()
        )
    assert q["amount_ht"] == 349900 and "2027-2028" in q["designation"]
    assert Offer.objects.get(code="equipe-education").annual_price == 349900
