"""Outgoing account e-mails (Celery)."""

from celery import shared_task
from django.conf import settings
from django.core.mail import send_mail


@shared_task(name="accounts.send_invitation", autoretry_for=(OSError,), max_retries=3)
def send_invitation(
    email: str, first_name: str, company: str, username: str, link: str, expires: str
) -> None:
    """EF-09: the agent opens the link on their phone and chooses a password."""
    send_mail(
        f"{company} — activez votre accès PointQR",
        (
            f"Bonjour {first_name},\n\n"
            f"{company} utilise PointQR pour le pointage. Pour activer votre accès, ouvrez ce "
            f"lien sur votre téléphone et choisissez votre mot de passe :\n\n{link}\n\n"
            f"Votre identifiant : {username}\n"
            f"Ce lien est personnel et valable jusqu'au {expires}.\n\n"
            "Au premier pointage, votre téléphone sera lié à votre compte.\n\n— PointQR"
        ),
        settings.DEFAULT_FROM_EMAIL,
        [email],
    )


@shared_task(name="accounts.send_password_reset", autoretry_for=(OSError,), max_retries=3)
def send_password_reset(
    email: str, name: str, company: str, username: str, link: str, expires: str
) -> None:
    """Forgotten password or reset by an administrator: a single-use link."""
    send_mail(
        f"{company} — nouveau mot de passe PointQR",
        (
            f"Bonjour {name},\n\n"
            "Pour choisir un nouveau mot de passe PointQR, ouvrez ce lien :\n\n"
            f"{link}\n\n"
            f"Votre identifiant : {username}\n"
            f"Ce lien ne sert qu'une fois et expire le {expires}.\n\n"
            "Vous n'avez rien demandé ? Ignorez ce message : votre mot de passe actuel reste "
            "valable.\n\n— PointQR"
        ),
        settings.DEFAULT_FROM_EMAIL,
        [email],
    )


JOIN_MAILS = {
    "confirm": (
        "Confirmez votre adhésion à {company}",
        "Bonjour,\n\nPour rejoindre {company} sur PointQR, confirmez votre adresse en ouvrant ce "
        "lien dans les 48 heures :\n\n{link}\n\nVotre accès sera alors activé.\n\n— PointQR",
    ),
    "approved": (
        "{company} a validé votre adhésion",
        "Bonjour {first_name},\n\nVotre adhésion à {company} est validée : vous pouvez pointer "
        "avec l'application PointQR. Au premier pointage, votre téléphone sera lié à votre "
        "compte.\n\n— PointQR",
    ),
}


@shared_task(name="accounts.send_join_mail", autoretry_for=(OSError,), max_retries=3)
def send_join_mail(kind: str, email: str, context: dict[str, str]) -> None:
    """EF-52: confirmation of the address (domain check) and validation notice."""
    subject, body = JOIN_MAILS[kind]
    send_mail(
        subject.format(**context), body.format(**context), settings.DEFAULT_FROM_EMAIL, [email]
    )
