"""Sends one e-mail through each configured provider (EMAIL_URL, then EMAIL_FALLBACK_URL).

Each provider is tried on its own, so a working fallback cannot hide a broken main one.
"""

from typing import Any

from django.conf import settings
from django.core.mail import EmailMessage
from django.core.management.base import BaseCommand, CommandError

from common.mail import providers


class Command(BaseCommand):
    help = "Envoie un e-mail de test par chaque service (EMAIL_URL, puis EMAIL_FALLBACK_URL)."

    def add_arguments(self, parser: Any) -> None:
        parser.add_argument("to", nargs="?", help="Destinataire (par défaut SUPPORT_EMAIL).")

    def handle(self, *args: Any, **options: Any) -> None:
        to = options["to"] or settings.SUPPORT_EMAIL
        if not to:
            raise CommandError("Indiquez un destinataire, ou renseignez SUPPORT_EMAIL.")
        configured = providers(fail_silently=False)
        failures = 0
        for rank, (host, connection) in enumerate(configured):
            role = "principal" if rank == 0 else "secours"
            backend = type(connection).__module__.rsplit(".", 1)[-1]
            label = f"{backend} {host}".strip()
            self.stdout.write(
                f"[{role}] Envoi via {label} de {settings.DEFAULT_FROM_EMAIL} à {to}…"
            )
            message = EmailMessage(
                "PointQR — e-mail de test",
                "Si vous lisez ce message, l'envoi des e-mails de PointQR fonctionne "
                f"(service {role} : {host or backend}).\n\n— PointQR",
                settings.DEFAULT_FROM_EMAIL,
                [to],
            )
            try:
                connection.send_messages([message])
            except OSError as exc:  # SMTP refused, wrong key, unreachable host…
                failures += 1
                self.stderr.write(self.style.ERROR(f"[{role}] Échec de l'envoi : {exc}"))
                continue
            if backend == "console":
                self.stdout.write(
                    "Mode console : l'e-mail est affiché ci-dessus, il n'est pas parti."
                )
            else:
                self.stdout.write(
                    self.style.SUCCESS(f"[{role}] Envoyé : vérifiez la boîte (et les spams).")
                )
        if failures == len(configured):
            raise CommandError("Aucun service n'a pu envoyer l'e-mail.")
        if failures:
            self.stdout.write(
                self.style.WARNING("Un service a échoué : les e-mails passent par l'autre.")
            )
