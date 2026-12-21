"""Subscription lifecycle, limits and functions per offer (ADR-0017, RG-23 to RG-29).

The effective state is *computed* for a given day, so it is right even if the daily task has
not run yet: trial over → the free offer (RG-29); past the end date → 15 days of grace with
normal check-ins, then read only (RG-25). Nothing is ever deleted (RG-26).
"""

from dataclasses import dataclass, field
from datetime import date, timedelta
from typing import Any

from django.core.cache import cache
from django.db import transaction
from django.utils import timezone

from common.exceptions import DomainError

from .models import Company, Feature, Offer, Subscription, SubscriptionEvent

GRACE_DAYS = 15  # RG-25
TRIAL_DAYS = 14  # RG-29
WARNING_RATIO = 0.8  # RG-24
FREE_HISTORY_DAYS = 92  # « 3 mois » for the free offer (§11.2)
FREE_CODE = "gratuit"
_CACHE_SECONDS = 60


class Status:
    TRIAL = "trial"
    ACTIVE = "active"
    GRACE = "grace"
    READ_ONLY = "read_only"
    NONE = "none"
    ARCHIVED = "archived"


LABELS = {
    Status.TRIAL: "Essai",
    Status.ACTIVE: "Actif",
    Status.GRACE: "Période de grâce",
    Status.READ_ONLY: "Lecture seule",
    Status.NONE: "Sans abonnement",
    Status.ARCHIVED: "Archivée",
}

RESOURCES = {"agents": "agents actifs", "sites": "sites", "admins": "administrateurs secondaires"}


@dataclass(frozen=True)
class State:
    status: str
    offer: Offer | None
    subscription: Subscription | None
    limits: dict[str, int | None] = field(default_factory=dict)
    features: frozenset[str] = frozenset()
    end_date: date | None = None
    grace_ends_on: date | None = None
    trial_ends_on: date | None = None

    @property
    def read_only(self) -> bool:
        return self.status in (Status.READ_ONLY, Status.NONE, Status.ARCHIVED)

    def has(self, feature: str) -> bool:
        return feature in self.features


def _grace_days() -> int:
    """RG-25, set by the PointQR team in the platform settings (15 days by default)."""
    from apps.control.services import grace_days

    return grace_days()


def free_offer() -> Offer | None:
    return Offer.objects.filter(code=FREE_CODE).first()


def recommended_offer(offer_range: str, agents: int | None) -> Offer | None:
    """The smallest published offer of the range that holds ``agents``, else its « sur devis ».

    The brackets of the sign-up form come from the same catalogue: a price or a limit edited in
    the console changes the recommendation without a developer (EF-44).
    """
    if agents is None:
        return None
    free = free_offer()  # one free offer for every range (spec §11.1)
    if free is not None and free.is_active and agents <= (free.max_agents or 0):
        return free
    offers = Offer.objects.filter(published=True, is_active=True, range=offer_range)
    sized = (
        offers.filter(on_quote=False, is_free=False, max_agents__gte=agents)
        .order_by("max_agents")
        .first()
    )
    return sized or offers.filter(on_quote=True).order_by("display_order").first()


def current_subscription(company: Company) -> Subscription | None:
    return (
        company.subscriptions.select_related("offer")
        .exclude(status=Subscription.Status.CANCELLED)
        .order_by("-start_date", "-created_at")
        .first()
    )


def _limits(source: Offer | Subscription) -> dict[str, int | None]:
    return {"agents": source.max_agents, "sites": source.max_sites, "admins": source.max_admins}


def _effective_limits(
    source: Offer | Subscription, sub: Subscription, today: date
) -> dict[str, int | None]:
    """Limits of ``source``, plus the add-ons (EF-63) and the capacity granted (EF-47) today."""
    limits = _limits(source)
    from apps.billing.services import extra_agents, extra_sites

    # EF-63: sites and agents bought as add-ons for their period.
    for resource, bought in (
        ("sites", extra_sites(sub.company_id, today)),
        ("agents", extra_agents(sub.company_id, today)),
    ):
        if bought and limits[resource] is not None:
            limits[resource] = int(limits[resource] or 0) + bought
    if sub.bonus_until and today <= sub.bonus_until:
        for resource, extra in (("agents", sub.bonus_agents), ("sites", sub.bonus_sites)):
            if limits[resource] is not None and extra:
                limits[resource] = int(limits[resource] or 0) + extra
    return limits


def state(company: Company, today: date | None = None) -> State:
    """Effective state of the company's subscription on ``today`` (default: now)."""
    today = today or timezone.localdate()
    sub = current_subscription(company)
    if sub is None:
        return State(Status.NONE, None, None)
    if company.status == Company.Status.ARCHIVED:  # RG-30: readable and exportable only
        return State(Status.ARCHIVED, sub.offer, sub, _limits(sub), frozenset(sub.features))
    if sub.status == Subscription.Status.TRIAL and sub.trial_ends_on and today > sub.trial_ends_on:
        # RG-29: the trial is over and nothing was paid → back to the free offer.
        free = free_offer()
        if free is not None:
            return State(
                Status.ACTIVE,
                free,
                sub,
                _limits(free),
                frozenset(free.features),
                trial_ends_on=sub.trial_ends_on,
            )
    status = Status.TRIAL if sub.status == Subscription.Status.TRIAL else Status.ACTIVE
    grace_ends = sub.end_date + timedelta(days=_grace_days()) if sub.end_date else None
    if grace_ends and sub.grace_until and sub.grace_until > grace_ends:
        grace_ends = sub.grace_until  # EF-47: grace granted by the PointQR team
    if sub.end_date and today > sub.end_date:
        status = Status.GRACE if grace_ends and today <= grace_ends else Status.READ_ONLY
    return State(
        status,
        sub.offer,
        sub,
        _effective_limits(sub, sub, today),
        frozenset(sub.features),
        end_date=sub.end_date,
        grace_ends_on=grace_ends,
        trial_ends_on=sub.trial_ends_on,
    )


def cached_state(company: Company) -> State:
    """Same as ``state``, cached one minute (checked on every write request)."""
    key = f"pq:subscription:{company.id}:{timezone.localdate()}"
    found = cache.get(key)
    if found is None:
        found = state(company)
        cache.set(key, found, _CACHE_SECONDS)
    return found


def forget(company: Company) -> None:
    cache.delete(f"pq:subscription:{company.id}:{timezone.localdate()}")


# --- usage and limits (RG-23, RG-24, EF-59) --------------------------------------------------


def usage(company: Company) -> dict[str, int]:
    """Active agents (badges included), active sites, secondary administrators (RG-23)."""
    from apps.accounts.models import Role, User
    from apps.organization.models import Agent, Site
    from apps.tenancy.context import tenant_context

    with tenant_context(company.id):
        return {
            "agents": Agent.objects.filter(status=Agent.Status.ACTIVE).count(),
            "sites": Site.objects.filter(is_active=True).count(),
            "admins": User.objects.filter(roles__contains=[Role.ADMIN], is_active=True)
            .exclude(roles__contains=[Role.OWNER])
            .count(),
        }


def excess_over(company: Company, offer: Offer) -> dict[str, int]:
    """What the company uses beyond ``offer`` (RG-27), its valid add-ons and bonus included."""
    sub = current_subscription(company)
    limits = _effective_limits(offer, sub, timezone.localdate()) if sub else _limits(offer)
    used = usage(company)
    return {
        r: used[r] - limit for r, limit in limits.items() if limit is not None and used[r] > limit
    }


def upgrade_for(company: Company, resource: str, needed: int) -> Offer | None:
    """The smallest offer of the same range whose limit fits ``needed``."""
    current = state(company).offer
    offer_range = current.range if current else Offer.Range.GENERAL
    candidates = Offer.objects.filter(is_active=True, range=offer_range, on_quote=False)
    field_name = f"max_{resource}"
    fitting = [
        o for o in candidates if getattr(o, field_name) is None or getattr(o, field_name) >= needed
    ]
    return min(fitting, key=lambda o: o.monthly_price or o.annual_price or 0, default=None)


#: Limits that can be raised by an add-on (EF-63) instead of a new offer.
ADD_ONS = {"agents": "agents supplémentaires", "sites": "sites supplémentaires"}


def check_limit(company: Company, resource: str, adding: int = 1) -> None:
    """Blocks a *new* addition at 100 % of the offer (RG-24); existing ones are untouched."""
    current = state(company)
    if current.read_only:
        raise read_only_error()
    limit = current.limits.get(resource)
    if limit is None:
        return
    used = usage(company)[resource]
    if used + adding <= limit:
        return
    upgrade = upgrade_for(company, resource, used + adding)
    hint = f" Passez à l'offre {upgrade.name}." if upgrade else " Contactez l'équipe PointQR."
    if resource in ADD_ONS:  # a few more agents or sites, without changing offer
        hint += f" Ou ajoutez des {ADD_ONS[resource]} dans « Abonnement »."
    raise DomainError(
        f"Limite de l'offre {current.offer.name if current.offer else ''} atteinte : "
        f"{limit} {RESOURCES[resource]}.{hint}",
        code="quota_exceeded",
        status_code=402,
    )


def warnings(company: Company) -> list[dict[str, Any]]:
    """Limits at 80 % or more (RG-24), shown to the administrators."""
    current = state(company)
    used = usage(company)
    found = []
    for resource, limit in current.limits.items():
        if limit and used[resource] >= WARNING_RATIO * limit:
            found.append(
                {
                    "resource": resource,
                    "used": used[resource],
                    "limit": limit,
                    "blocked": used[resource] >= limit,
                }
            )
    return found


# --- functions per offer (§11.2) ---------------------------------------------------------------


def require(company: Company, feature: str) -> None:
    if state(company).has(feature):
        return
    label = Feature(feature).label
    included = (
        Offer.objects.filter(is_active=True, features__contains=[feature], on_quote=False)
        .order_by("monthly_price")
        .first()
    )
    hint = f" Incluse à partir de l'offre {included.name}." if included else ""
    raise DomainError(
        f"« {label} » n'est pas inclus dans votre offre.{hint}",
        code="feature_unavailable",
        status_code=402,
    )


def history_floor(company: Company) -> date | None:
    """First day visible in the history: 3 months for the free offer, none otherwise."""
    if state(company).has(Feature.FULL_HISTORY):
        return None
    return timezone.localdate() - timedelta(days=FREE_HISTORY_DAYS)


def read_only_error() -> DomainError:
    return DomainError(
        "Abonnement expiré : l'espace est en lecture seule. Vos données restent consultables et "
        "exportables ; renouvelez l'abonnement pour reprendre.",
        code="read_only",
        status_code=402,
    )


# --- changes, always recorded (v1.2 « historique d'abonnement ») ---------------------------


def _snapshot(sub: Subscription | None) -> dict[str, Any] | None:
    if sub is None:
        return None
    return {
        "offer": sub.offer.code,
        "limits": _limits(sub),
        "features": sorted(sub.features),
        "billing": sub.billing,
        "start_date": sub.start_date.isoformat(),
        "end_date": sub.end_date.isoformat() if sub.end_date else None,
        "trial_ends_on": sub.trial_ends_on.isoformat() if sub.trial_ends_on else None,
        "status": sub.status,
        "pioneer_discount": sub.pioneer_discount,
    }


def record_event(
    company: Company,
    kind: str,
    *,
    author: Any = None,
    subscription: Subscription | None = None,
    before: Any = None,
    after: Any = None,
) -> SubscriptionEvent:
    return SubscriptionEvent.objects.create(
        company=company,
        subscription=subscription,
        kind=kind,
        author=author if getattr(author, "is_authenticated", False) else None,
        before=before,
        after=after,
    )


def assign_offer(
    company: Company,
    offer: Offer,
    *,
    author: Any = None,
    billing: str = Subscription.Billing.MONTHLY,
    start_date: date | None = None,
    end_date: date | None = None,
    trial_days: int = 0,
    pioneer_discount: bool = False,
    paid: bool = False,
) -> Subscription:
    """Gives ``company`` a new subscription to ``offer`` (EF-02, EF-60, RG-27, RG-28).

    A smaller offer is refused while the usage exceeds its limits (RG-27): the main
    administrator first deactivates the agents or sites in excess. An order already ``paid`` is
    always honoured (it was checked when placed): the limits then only block new additions.
    """
    if not offer.is_active and not paid:
        raise DomainError("Cette offre n'est plus attribuable.", code="offer_inactive")
    excess = {} if paid else excess_over(company, offer)
    if excess:
        detail = ", ".join(f"{n} {RESOURCES[r]} de trop" for r, n in excess.items())
        raise DomainError(
            f"L'usage dépasse les limites de l'offre {offer.name} ({detail}). "
            "L'administrateur principal doit d'abord les désactiver.",
            code="usage_exceeds_offer",
            status_code=409,
        )
    start = start_date or timezone.localdate()
    trial_ends = start + timedelta(days=trial_days) if trial_days else None
    with transaction.atomic():
        previous = current_subscription(company)
        if previous is not None:
            previous.status = Subscription.Status.CANCELLED
            previous.save(update_fields=["status"])
        sub = Subscription.objects.create(
            company=company,
            offer=offer,
            max_agents=offer.max_agents,
            max_sites=offer.max_sites,
            max_admins=offer.max_admins,
            features=list(offer.features),
            billing=billing,
            start_date=start,
            end_date=None if offer.is_free else end_date,
            trial_ends_on=trial_ends,
            pioneer_discount=pioneer_discount,
            status=Subscription.Status.TRIAL if trial_days else Subscription.Status.ACTIVE,
        )
        record_event(
            company,
            "offer_assigned" if previous is None else "offer_changed",
            author=author,
            subscription=sub,
            before=_snapshot(previous),
            after=_snapshot(sub),
        )
    forget(company)
    return sub


def grant(
    company: Company,
    *,
    author: Any,
    reason: str,
    grace_until: date | None = None,
    bonus_agents: int = 0,
    bonus_sites: int = 0,
    bonus_until: date | None = None,
) -> Subscription:
    """EF-47: the PointQR team grants a grace or a temporary capacity, always recorded."""
    sub = current_subscription(company)
    if sub is None:
        raise DomainError("Cette entreprise n'a pas d'abonnement.", code="no_subscription")
    before = {
        "grace_until": sub.grace_until.isoformat() if sub.grace_until else None,
        "bonus_agents": sub.bonus_agents,
        "bonus_sites": sub.bonus_sites,
        "bonus_until": sub.bonus_until.isoformat() if sub.bonus_until else None,
    }
    if grace_until is not None:
        sub.grace_until = grace_until
    if bonus_until is not None:
        sub.bonus_agents, sub.bonus_sites, sub.bonus_until = bonus_agents, bonus_sites, bonus_until
    sub.save(update_fields=["grace_until", "bonus_agents", "bonus_sites", "bonus_until"])
    after = {
        "grace_until": sub.grace_until.isoformat() if sub.grace_until else None,
        "bonus_agents": sub.bonus_agents,
        "bonus_sites": sub.bonus_sites,
        "bonus_until": sub.bonus_until.isoformat() if sub.bonus_until else None,
        "reason": reason,
    }
    record_event(company, "granted", author=author, subscription=sub, before=before, after=after)
    forget(company)
    return sub
