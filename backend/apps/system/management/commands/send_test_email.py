"""Sends one e-mail through the configured server (Brevo in production) to check delivery."""

from typing import Any

from django.conf import settings
from django.core.mail import send_mail
from django.core.management.base import BaseCommand, CommandError


class Command(BaseCommand):
    help = "Envoie un e-mail de test (vérifie Brevo : EMAIL_URL et DEFAULT_FROM_EMAIL)."

    def add_arguments(self, parser: Any) -> None:
        parser.add_argument("to", nargs="?", help="Destinataire (par défaut SUPPORT_EMAIL).")

    def handle(self, *args: Any, **options: Any) -> None:
        to = options["to"] or settings.SUPPORT_EMAIL
        if not to:
            raise CommandError("Indiquez un destinataire, ou renseignez SUPPORT_EMAIL.")
        backend = settings.EMAIL_BACKEND.rsplit(".", 2)[-2]
        host = getattr(settings, "EMAIL_HOST", "")
        self.stdout.write(f"Envoi via {backend} {host} de {settings.DEFAULT_FROM_EMAIL} à {to}…")
        try:
            send_mail(
                "PointQR — e-mail de test",
                "Si vous lisez ce message, l'envoi des e-mails de PointQR fonctionne.\n\n— PointQR",
                settings.DEFAULT_FROM_EMAIL,
                [to],
            )
        except OSError as exc:  # SMTP refused, wrong key, unreachable host…
            raise CommandError(f"Échec de l'envoi : {exc}") from exc
        if backend == "console":
            self.stdout.write("Mode console : l'e-mail est affiché ci-dessus, il n'est pas parti.")
        else:
            self.stdout.write(self.style.SUCCESS("Envoyé : vérifiez la boîte (et les spams)."))
