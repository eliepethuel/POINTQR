"""Daily subscription watch (RG-24, RG-25, RG-29, ADR-0017).

The state is computed on the fly (``lifecycle.state``); this task only *records* each change
of state in the subscription history and tells the administrators, once.
"""

from datetime import timedelta
from typing import Any

from celery import shared_task
from django.utils import timezone

from apps.notifications.models import Notification
from apps.notifications.services import administrators, notify

from . import lifecycle
from .models import Company, SubscriptionEvent
from .scoping import for_each_active_company

LINK = "/app/abonnement"
REMINDER_DAYS = (30, 7)  # before the end date

MESSAGES = {
    lifecycle.Status.ACTIVE: (
        "Abonnement actif",
        "Votre abonnement est actif : toutes les fonctions de votre offre sont disponibles.",
    ),
    lifecycle.Status.GRACE: (
        "Abonnement échu : période de grâce",
        "L'abonnement est arrivé à échéance. Les pointages continuent pendant 15 jours ; "
        "renouvelez-le pour éviter le passage en lecture seule.",
    ),
    lifecycle.Status.READ_ONLY: (
        "Espace en lecture seule",
        "La période de grâce est terminée : les pointages sont refusés et les modifications "
        "bloquées. Vos données restent consultables et exportables.",
    ),
}


def _reminder_days() -> tuple[int, ...]:
    from apps.control.services import reminder_days

    return reminder_days() or REMINDER_DAYS


def _last_status(company: Company) -> str:
    event = (
        SubscriptionEvent.objects.filter(company=company, kind="status_changed")
        .order_by("-created_at")
        .first()
    )
    return str((event.after or {}).get("status")) if event else lifecycle.Status.ACTIVE


def _once(title: str, days: int = 30) -> bool:
    """True if this alert was not already sent recently (one notice, not one per day)."""
    since = timezone.now() - timedelta(days=days)
    return not Notification.objects.filter(
        kind=Notification.Kind.SUBSCRIPTION, title=title, created_at__gte=since
    ).exists()


def watch(company: Company) -> int:
    today = timezone.localdate()
    current = lifecycle.state(company, today)
    sent = 0
    admins = administrators()

    previous = _last_status(company)
    status = current.status
    sub = current.subscription
    if sub is not None and sub.status == "trial" and status == lifecycle.Status.ACTIVE:
        status = "trial_over"  # RG-29: back on the free offer
    if status != previous:
        lifecycle.record_event(
            company,
            "status_changed",
            subscription=sub,
            before={"status": previous},
            after={"status": status},
        )
        if status == "trial_over":
            title, body = (
                "Fin de l'essai",
                "L'essai est terminé : votre espace est revenu à l'offre Gratuit. Vos données "
                "sont conservées ; choisissez une offre pour retrouver toutes les fonctions.",
            )
            notify(admins, Notification.Kind.SUBSCRIPTION, title, body, LINK, email=True)
            sent += 1
        elif status in MESSAGES and previous != "trial":
            title, body = MESSAGES[status]
            notify(admins, Notification.Kind.SUBSCRIPTION, title, body, LINK, email=True)
            sent += 1

    if current.end_date and current.status == lifecycle.Status.ACTIVE:
        left = (current.end_date - today).days
        if left in _reminder_days():
            title = f"Échéance de l'abonnement dans {left} jours"
            if _once(title, days=left):
                body = f"L'abonnement arrive à échéance le {current.end_date:%d/%m/%Y}."
                notify(admins, Notification.Kind.SUBSCRIPTION, title, body, LINK, email=True)
                sent += 1

    for warning in lifecycle.warnings(company):
        label = lifecycle.RESOURCES[warning["resource"]]
        state = "atteinte" if warning["blocked"] else "à 80 %"
        title = f"Limite de l'offre {state} : {warning['used']}/{warning['limit']} {label}"
        if _once(title):
            body = "Passez à l'offre supérieure pour continuer à ajouter des éléments."
            notify(admins, Notification.Kind.SUBSCRIPTION, title, body, LINK)
            sent += 1
    lifecycle.forget(company)
    return sent


@shared_task(name="tenancy.subscription_watch")
def subscription_watch() -> list[Any]:
    return for_each_active_company(watch)


@shared_task(name="tenancy.archive_inactive")
def archive_inactive() -> list[Any]:
    """RG-30: warn, then archive, free spaces without any check-in for 6 months."""
    from .archiving import check

    return for_each_active_company(check)


@shared_task(name="tenancy.send_signup_mail", autoretry_for=(OSError,), max_retries=3)
def send_signup_mail(kind: str, email: str, context: dict[str, str]) -> None:
    """E-mails of the self sign-up (EF-50): confirmation link, known address, welcome."""
    from common.emails import build_email

    company, name = context["company"], context.get("name", "")
    if kind == "confirm":
        message = build_email(
            f"Confirmez la création de {company} sur PointQR",
            f"Confirmez votre adresse e-mail pour ouvrir l'espace de {company}. Vous "
            "aurez 14 jours d'essai de toutes les fonctions, sans carte bancaire.",
            [email],
            name=name,
            title=f"Plus qu'une étape pour {company}",
            button=("Confirmer mon adresse", context["link"]),
            note="Ce lien est valable 48 heures. Vous n'êtes pas à l'origine de cette "
            "inscription ? Ignorez ce message.",
        )
    elif kind == "already":
        message = build_email(
            "Votre espace PointQR existe déjà",
            "Une inscription a été demandée avec cette adresse, qui administre déjà "
            f"l'espace de {company}.",
            [email],
            name=name,
            button=("Me connecter", context["login"]),
            details=[("Code entreprise", context["code"])],
            note="Vous n'êtes pas à l'origine de cette demande ? Ignorez ce message.",
        )
    else:
        message = build_email(
            f"Bienvenue sur PointQR : l'espace de {company} est prêt",
            f"L'espace de {company} est créé, avec 14 jours d'essai de toutes les "
            "fonctions.\n\nÀ la première connexion, vous activerez la double authentification, "
            "puis un assistant vous guidera : site, horaire, services, agents et borne.",
            [email],
            name=name,
            title="Bienvenue sur PointQR",
            button=("Ouvrir mon espace", context["login"]),
            details=[
                ("Code entreprise", context["code"]),
                ("Identifiant", context["username"]),
            ],
            note="Gardez ces informations : elles vous serviront à chaque connexion.",
        )
    message.send()
