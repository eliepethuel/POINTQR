"""Messages to the PointQR team: the « Aide » form of the app and the public contact form.

Nothing is stored: each message becomes an e-mail to ``SUPPORT_EMAIL`` (sent by Celery, retried
on network errors), with the sender's address as « Répondre à » so the team answers directly.
"""

from typing import Any

from django.conf import settings
from django.db import transaction

from common.exceptions import DomainError

from .tasks import send_support_message

SUPPORT_CATEGORIES = {
    "question": "Question",
    "problem": "Problème technique",
    "billing": "Abonnement et facturation",
    "suggestion": "Suggestion",
    "other": "Autre",
}
CONTACT_TOPICS = {
    "demo": "Demande de démonstration",
    "quote": "Demande de devis",
    "question": "Question",
    "other": "Autre",
}


def _deliver(subject: str, body: str, reply_to: str) -> None:
    if not settings.SUPPORT_EMAIL:
        raise DomainError(
            "Le support n'est pas encore joignable par ce formulaire : réessayez plus tard.",
            code="support_unavailable",
            status_code=503,
        )
    to = [reply_to] if reply_to else []
    transaction.on_commit(lambda: send_support_message.delay(subject, body, to))


def from_customer(user: Any, data: dict[str, Any]) -> None:
    """A message from a signed-in administrator, with their company and account attached."""
    company = user.company
    category = SUPPORT_CATEGORIES[data["category"]]
    lines = [
        f"Catégorie : {category}",
        f"Entreprise : {company.legal_name} (code {company.code})",
        f"De : {user} — identifiant {user.username}",
        f"E-mail : {user.email or 'non renseigné'}",
        f"Téléphone : {data.get('phone') or 'non renseigné'}",
    ]
    if data.get("page"):
        lines.append(f"Page : {data['page']}")
    body = (
        "\n".join(lines)
        + f"\n\nObjet : {data['subject']}\n\n{data['message']}\n\n— Formulaire « Aide » PointQR"
    )
    subject = f"[PointQR · Support] {category} — {company.legal_name} : {data['subject']}"
    _deliver(subject, body, user.email)


def from_visitor(data: dict[str, Any]) -> None:
    """A message from the public site (demo, quote, question)."""
    topic = CONTACT_TOPICS[data["topic"]]
    lines = [
        f"Demande : {topic}",
        f"Nom : {data['name']}",
        f"Entreprise : {data.get('company') or 'non renseignée'}",
        f"E-mail : {data.get('email') or 'non renseigné'}",
        f"Téléphone : {data.get('phone') or 'non renseigné'}",
    ]
    body = "\n".join(lines) + f"\n\n{data['message']}\n\n— Formulaire de contact du site PointQR"
    who = data.get("company") or data["name"]
    _deliver(f"[PointQR · Contact] {topic} — {who}", body, data.get("email", ""))
