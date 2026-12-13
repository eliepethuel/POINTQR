"""Checks the Jèko keys and lists the business's stores (to fill ``JEKO_STORE_ID``)."""

from typing import Any

from django.conf import settings
from django.core.management.base import BaseCommand, CommandError

from apps.billing import jeko
from common.exceptions import DomainError


class Command(BaseCommand):
    help = "Vérifie les clés Jèko et liste les magasins (identifiant à mettre dans JEKO_STORE_ID)."

    def handle(self, *args: Any, **options: Any) -> None:
        if not (settings.JEKO_API_KEY and settings.JEKO_API_KEY_ID):
            raise CommandError("JEKO_API_KEY et JEKO_API_KEY_ID ne sont pas renseignés.")
        try:
            stores = jeko.stores()
        except DomainError as exc:
            raise CommandError(f"Jèko refuse l'accès : {exc}") from exc
        if not stores:
            self.stdout.write(
                "Clés valides, mais aucun magasin : créez-en un dans le tableau de bord."
            )
            return
        for store in stores:
            mark = " ← JEKO_STORE_ID" if str(store.get("id")) == settings.JEKO_STORE_ID else ""
            self.stdout.write(f"{store.get('id')}  {store.get('name', '')}{mark}")
