"""Daily archive of the stored files: supporting documents, logos, photos, reports, attachments.

The database dump only holds their names. The files are read through the storage API, never from
the disk of the object store, so the archive is consistent and restores on any storage
(``restore_files``).
"""

import tarfile
import time
from collections.abc import Iterator
from pathlib import Path
from typing import Any

from django.core.files.storage import storages
from django.core.management.base import BaseCommand, CommandError
from django.utils import timezone

PREFIX = "pointqr-fichiers-"


def stored_files(storage: Any, folder: str = "") -> Iterator[str]:
    folders, files = storage.listdir(folder)
    base = f"{folder}/" if folder else ""
    yield from (base + name for name in sorted(files) if name)
    for name in sorted(folders):
        if name:
            yield from stored_files(storage, base + name)


class Command(BaseCommand):
    help = "Archive tous les fichiers stockés dans un .tar.gz daté."

    def add_arguments(self, parser: Any) -> None:
        parser.add_argument("--to", default="/backups", help="Dossier des sauvegardes")
        parser.add_argument("--keep-days", type=int, default=14)

    def handle(self, *args: Any, **options: Any) -> None:
        folder = Path(options["to"])
        target = folder / f"{PREFIX}{timezone.localtime():%Y-%m-%d_%H%M}.tar.gz"
        part = target.with_name(target.name + ".part")
        try:
            count = self._write(part)
            with tarfile.open(part) as archive:  # read back in full before it counts as a backup
                if len(archive.getmembers()) != count:
                    raise CommandError("Archive incomplète.")
            part.replace(target)
        finally:
            part.unlink(missing_ok=True)  # never leave a half-written archive behind
        limit = time.time() - options["keep_days"] * 86400
        for old in folder.glob(f"{PREFIX}*.tar.gz"):
            if old != target and old.stat().st_mtime < limit:
                old.unlink()
        self.stdout.write(f"files backup: {target} ({count} files, {target.stat().st_size} bytes)")

    def _write(self, path: Path) -> int:
        storage: Any = storages["default"]
        count = 0
        with tarfile.open(path, "w:gz") as archive:
            for name in stored_files(storage):
                try:
                    source = storage.open(name, "rb")
                except FileNotFoundError:
                    continue  # deleted since the listing
                with source:
                    info = tarfile.TarInfo(name)
                    info.size = source.size
                    info.mtime = int(time.time())
                    archive.addfile(info, source)
                count += 1
        return count
