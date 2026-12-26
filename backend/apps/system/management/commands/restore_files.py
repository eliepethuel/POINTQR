"""Puts the files of a ``backup_files`` archive back into the storage, under the same names."""

import tarfile
from typing import Any

from django.core.files.base import ContentFile
from django.core.files.storage import storages
from django.core.management.base import BaseCommand, CommandError


class Command(BaseCommand):
    help = "Restaure les fichiers d'une archive ; ceux qui existent déjà sont gardés."

    def add_arguments(self, parser: Any) -> None:
        parser.add_argument("archive")
        parser.add_argument("--overwrite", action="store_true", help="Remplace les fichiers")

    def handle(self, *args: Any, **options: Any) -> None:
        storage: Any = storages["default"]
        restored = kept = 0
        with tarfile.open(options["archive"]) as archive:
            for member in archive:
                content = archive.extractfile(member)
                if content is None:
                    continue
                if storage.exists(member.name):
                    if not options["overwrite"]:
                        kept += 1
                        continue
                    storage.delete(member.name)
                saved = storage.save(member.name, ContentFile(content.read()))
                if saved != member.name:
                    raise CommandError(
                        f"{member.name} a été enregistré sous un autre nom : {saved}"
                    )
                restored += 1
        self.stdout.write(f"{restored} fichier(s) restauré(s), {kept} déjà présent(s).")
