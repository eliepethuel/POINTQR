"""Outgoing account e-mails (Celery)."""

from celery import shared_task

from common.emails import app_url, build_email


@shared_task(name="accounts.send_invitation", autoretry_for=(OSError,), max_retries=3)
def send_invitation(
    email: str, first_name: str, company: str, username: str, link: str, expires: str
) -> None:
    """EF-09: the agent opens the link on their phone and chooses a password."""
    build_email(
        f"{company} — activez votre accès PointQR",
        f"Bonjour {first_name},\n\n"
        f"{company} utilise PointQR pour le pointage. Ouvrez ce message sur votre téléphone, puis "
        "activez votre accès en choisissant votre mot de passe.",
        [email],
        title="Activez votre accès",
        button=("Activer mon accès", link),
        details=[("Votre identifiant", username)],
        note=f"Ce lien est personnel et valable jusqu'au {expires}. Au premier pointage, votre "
        "téléphone sera lié à votre compte.",
    ).send()


@shared_task(name="accounts.send_password_reset", autoretry_for=(OSError,), max_retries=3)
def send_password_reset(
    email: str, name: str, company: str, username: str, link: str, expires: str
) -> None:
    """Forgotten password or reset by an administrator: a single-use link."""
    build_email(
        f"{company} — nouveau mot de passe PointQR",
        f"Bonjour {name},\n\nVous pouvez maintenant choisir un nouveau mot de passe.",
        [email],
        title="Choisissez un nouveau mot de passe",
        button=("Choisir mon mot de passe", link),
        details=[("Votre identifiant", username)],
        note=f"Ce lien ne sert qu'une fois et expire le {expires}. Vous n'avez rien demandé ? "
        "Ignorez ce message : votre mot de passe actuel reste valable.",
    ).send()


@shared_task(name="accounts.send_join_mail", autoretry_for=(OSError,), max_retries=3)
def send_join_mail(kind: str, email: str, context: dict[str, str]) -> None:
    """EF-52: confirmation of the address (domain check) and validation notice."""
    company = context["company"]
    if kind == "confirm":
        message = build_email(
            f"Confirmez votre adhésion à {company}",
            f"Bonjour,\n\nPour rejoindre {company} sur PointQR, confirmez votre adresse e-mail. "
            "Votre accès sera alors activé.",
            [email],
            button=("Confirmer mon adresse", context["link"]),
            note="Ce lien est valable 48 heures.",
        )
    else:
        message = build_email(
            f"{company} a validé votre adhésion",
            f"Bonjour {context['first_name']},\n\nVotre adhésion à {company} est validée : vous "
            "pouvez pointer avec PointQR.",
            [email],
            button=("Ouvrir PointQR", app_url("/connexion")),
            note="Au premier pointage, votre téléphone sera lié à votre compte.",
        )
    message.send()
