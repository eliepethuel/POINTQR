"""Self sign-up of a company (EF-50, EF-51, ENF-24, ADR-0018).

1. ``register`` creates the company « en attente », its main administrator and the proof of
   acceptance of the CGU and of the data processing agreement, then e-mails a link.
2. ``confirm`` checks the link: the company becomes active, the 14-day trial starts, and the
   main administrator can sign in (with the second factor, like every administrator).

Nothing tells a visitor whether an address is already known: ``register`` answers the same way
and the e-mail sent differs (anti-enumeration, ENF-11).
"""

import hashlib
import re
import secrets
import unicodedata
from dataclasses import dataclass
from datetime import timedelta
from typing import Any

from django.conf import settings
from django.contrib.auth.password_validation import validate_password
from django.core.exceptions import ValidationError
from django.db import transaction
from django.utils import timezone
from django.utils.text import slugify

from apps.audit.services import record
from common.crypto import link_code
from common.exceptions import DomainError

from . import lifecycle
from .context import tenant_context
from .models import Company, Offer, Signup, Subscription

#: Country → time zone of the main city (the administrator can change it in Paramètres).
TIMEZONES = {
    "CI": "Africa/Abidjan",
    "SN": "Africa/Dakar",
    "BF": "Africa/Ouagadougou",
    "ML": "Africa/Bamako",
    "TG": "Africa/Lome",
    "BJ": "Africa/Porto-Novo",
    "NE": "Africa/Niamey",
    "GN": "Africa/Conakry",
    "CM": "Africa/Douala",
    "GA": "Africa/Libreville",
    "CD": "Africa/Kinshasa",
    "CG": "Africa/Brazzaville",
    "FR": "Europe/Paris",
}


@dataclass(frozen=True, slots=True)
class Confirmed:
    company: Company
    username: str


def _hash(token: str) -> str:
    return hashlib.sha256(token.strip().encode()).hexdigest()


def _ascii(text: str) -> str:
    return unicodedata.normalize("NFKD", text).encode("ascii", "ignore").decode()


def make_code(legal_name: str) -> str:
    """« Ministère de la Santé » → MINISTER42: letters of the name, then two digits if taken."""
    letters = re.sub(r"[^A-Z0-9]", "", _ascii(legal_name).upper())
    stem = (letters or "PQ")[:8].ljust(4, "Q")
    if not Company.objects.filter(code=stem).exists():
        return stem
    for _ in range(50):
        code = f"{stem[:8]}{secrets.randbelow(90) + 10}"
        if not Company.objects.filter(code=code).exists():
            return code
    raise DomainError("Réessayez dans un instant.", code="code_unavailable", status_code=503)


def make_slug(legal_name: str) -> str:
    base = slugify(_ascii(legal_name))[:50].strip("-") or "entreprise"
    slug, n = base, 1
    while Company.objects.filter(slug=slug).exists():
        n += 1
        slug = f"{base}-{n}"
    return slug


def _send(kind: str, email: str, **context: str) -> None:
    from .tasks import send_signup_mail

    transaction.on_commit(lambda: send_signup_mail.delay(kind, email, context))


def _new_link(signup: Signup) -> str:
    token = link_code()
    signup.token_hash = _hash(token)
    signup.expires_at = timezone.now() + timedelta(hours=settings.SIGNUP_CONFIRM_HOURS)
    return f"{settings.FRONTEND_URL}/inscription/confirmer/{token}"


def _trial_offer(company: Company) -> Offer | None:
    """The 14-day trial: the offer recommended for the announced head count, so the company
    tries what it will buy. Free or on-quote recommendation: the usual premium trial offer."""
    recommended = lifecycle.recommended_offer(company.offer_range, company.expected_agents)
    if recommended is not None and not recommended.is_free and not recommended.on_quote:
        return recommended
    return Offer.objects.filter(code=settings.SIGNUP_TRIAL_OFFER, is_active=True).first()


def register(data: dict[str, Any], *, request: Any = None) -> None:
    if not settings.SIGNUP_ENABLED:
        raise DomainError(
            "Les inscriptions sont fermées pour le moment : contactez l'équipe PointQR.",
            code="signup_closed",
            status_code=403,
        )
    from apps.accounts.models import Role, User

    email = data["email"].strip().lower()
    existing = Signup.objects.select_related("company").filter(email=email).first()
    if existing is not None:
        if existing.confirmed_at is None:  # lost the first e-mail: a fresh link
            link = _new_link(existing)
            existing.save(update_fields=["token_hash", "expires_at"])
            _send(
                "confirm",
                email,
                company=existing.company.legal_name,
                name=existing.company.contact_name,
                link=link,
            )
        else:
            _send(
                "already",
                email,
                company=existing.company.legal_name,
                name=existing.company.contact_name,
                code=existing.company.code,
                login=f"{settings.FRONTEND_URL}/connexion",
            )
        return

    try:
        validate_password(data["password"])
    except ValidationError as exc:
        raise DomainError(" ".join(exc.messages), code="weak_password") from exc

    country = data.get("country") or "CI"
    meta = getattr(request, "META", {}) if request is not None else {}
    with transaction.atomic():
        company = Company.objects.create(
            legal_name=data["legal_name"].strip(),
            slug=make_slug(data["legal_name"]),
            code=make_code(data["legal_name"]),
            sector=data.get("sector", ""),
            country=country,
            timezone=TIMEZONES.get(country, "Africa/Abidjan"),
            contact_name=data["full_name"].strip(),
            contact_email=(data.get("company_email") or email).lower(),
            contact_phone=data.get("phone", ""),
            size=data.get("size", ""),
            expected_agents=data.get("expected_agents"),
            offer_range=data.get("offer_range") or Offer.Range.GENERAL,
            status=Company.Status.PENDING,
        )
        signup = Signup(
            company=company,
            email=email,
            terms_version=settings.TERMS_VERSION,
            dpa_version=settings.DPA_VERSION,
            accepted_at=timezone.now(),
            ip_address=meta.get("REMOTE_ADDR") or None,
            user_agent=str(meta.get("HTTP_USER_AGENT", ""))[:255],
        )
        link = _new_link(signup)
        signup.save()
        with tenant_context(company.id):
            User.objects.create_user(
                email,
                data["password"],
                company=company,
                email=email,
                display_name=data["full_name"].strip(),
                roles=[Role.OWNER],
            )
            record(
                "company.signed_up",
                company,
                actor=None,
                request=request,
                after={
                    "email": email,
                    "terms_version": signup.terms_version,
                    "dpa_version": signup.dpa_version,
                },
            )
        _send(
            "confirm",
            email,
            company=company.legal_name,
            name=company.contact_name,
            link=link,
        )


@transaction.atomic
def confirm(token: str, *, request: Any = None) -> Confirmed:
    signup = (  # locked: two clicks on the button at once start a single trial
        Signup.objects.select_for_update(of=("self",))
        .select_related("company")
        .filter(token_hash=_hash(token))
        .first()
    )
    if signup and signup.confirmed_at and signup.company.status == Company.Status.ACTIVE:
        return Confirmed(signup.company, signup.email)  # clicked again: the same page, no change
    if signup is None or signup.expires_at <= timezone.now():
        raise DomainError(
            "Ce lien de confirmation est invalide ou expiré : refaites l'inscription avec la même "
            "adresse pour en recevoir un nouveau.",
            code="signup_link_invalid",
        )
    company = signup.company
    if company.status != Company.Status.PENDING:
        raise DomainError(
            "Cette entreprise est suspendue : contactez l'équipe PointQR.",
            code="company_suspended",
            status_code=403,
        )
    trial = _trial_offer(company)
    with transaction.atomic():
        signup.confirmed_at = timezone.now()
        signup.save(update_fields=["confirmed_at"])
        company.status = Company.Status.ACTIVE
        company.save(update_fields=["status", "updated_at"])
        if trial is not None:  # RG-29: 14 days of a premium offer, then « gratuit »
            lifecycle.assign_offer(
                company,
                trial,
                trial_days=settings.SIGNUP_TRIAL_DAYS,
                billing=(
                    Subscription.Billing.SCHOOL_YEAR
                    if trial.range == Offer.Range.EDUCATION
                    else Subscription.Billing.MONTHLY
                ),
            )
        else:
            free = lifecycle.free_offer()
            if free is None:
                raise DomainError("Aucune offre n'est configurée.", code="no_offer")
            lifecycle.assign_offer(company, free)
        with tenant_context(company.id):
            record("company.email_confirmed", company, actor=None, request=request)
    _send(
        "welcome",
        signup.email,
        company=company.legal_name,
        name=company.contact_name,
        code=company.code,
        username=signup.email,
        login=f"{settings.FRONTEND_URL}/connexion",
    )
    return Confirmed(company, signup.email)
