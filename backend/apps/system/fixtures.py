"""Builders shared by the automated-test commands ``e2e_prepare`` and ``prepare_loadtest``.

Development and CI only: the password and the second-factor secret below are public test values.
"""

import base64
from datetime import date, timedelta
from decimal import Decimal

from django.utils import timezone
from django_otp.plugins.otp_totp.models import TOTPDevice

from apps.accounts.models import User
from apps.organization.models import Agent, Site
from apps.organization.services import ensure_site_key
from apps.tenancy.models import Company, Subscription

TEST_PASSWORD = "Test-PointQR-2026"
# Base32, 32 characters: the end-to-end tests compute the same TOTP codes from it.
TEST_TOTP_SECRET = "PQRTESTPQRTESTPQRTESTPQRTESTPQRT"


def make_user(
    company: Company | None,
    username: str,
    roles: list[str],
    *,
    agent: Agent | None = None,
    display_name: str = "",
) -> User:
    if company is None:
        user = User.objects.create_superadmin(username, TEST_PASSWORD, display_name=display_name)
    else:
        user = User.objects.create_user(
            username,
            TEST_PASSWORD,
            company=company,
            roles=roles,
            agent=agent,
            display_name=display_name or username,
        )
    if user.mfa_required:
        key = base64.b32decode(TEST_TOTP_SECRET).hex()
        TOTPDevice.objects.create(user=user, name="Tests", key=key, confirmed=True)
    return user


def make_company(
    legal_name: str, slug: str, code: str, sector: str, plan: str, agents: int
) -> Company:
    company = Company.objects.create(
        legal_name=legal_name,
        slug=slug,
        code=code,
        sector=sector,
        contact_name="Direction",
        contact_email=f"contact@{slug}.ci",
        setup_completed_at=timezone.now(),  # prepared datasets need no setup assistant
    )
    from apps.tenancy import lifecycle
    from apps.tenancy.models import Offer

    sub = lifecycle.assign_offer(
        company,
        Offer.objects.get(code=plan),
        start_date=date.today() - timedelta(days=60),
        end_date=date.today() + timedelta(days=305),
    )
    if agents != sub.max_agents:  # a negotiated capacity, kept in the contract copy
        Subscription.objects.filter(id=sub.id).update(max_agents=agents)
    return company


def make_site(name: str, address: str, lat: str, lng: str, radius: int = 150) -> Site:
    site = Site(
        name=name, address=address, latitude=Decimal(lat), longitude=Decimal(lng), radius_m=radius
    )
    ensure_site_key(site)
    site.save()
    return site
