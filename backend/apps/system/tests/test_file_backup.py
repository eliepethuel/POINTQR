"""Backup of the stored files, and their restoration under the same names."""

import os
import tarfile
import time

import pytest
from django.core.files.base import ContentFile
from django.core.files.storage import storages
from django.core.management import call_command

FILES = {"logos/a.png": b"logo", "justificatifs/2026/12/b.pdf": b"%PDF", "vide.txt": b""}


@pytest.fixture
def storage(settings, tmp_path):
    settings.MEDIA_ROOT = str(tmp_path / "media")
    default = storages["default"]
    for name, content in FILES.items():
        default.save(name, ContentFile(content))
    return default


@pytest.fixture
def folder(tmp_path):
    path = tmp_path / "backups"
    path.mkdir()
    return path


def _read(storage, name):
    with storage.open(name) as handle:
        return handle.read()


def test_lost_files_come_back_under_the_same_names(storage, folder):
    call_command("backup_files", to=str(folder))
    (archive,) = folder.iterdir()
    with tarfile.open(archive) as content:
        assert sorted(content.getnames()) == sorted(FILES)

    storage.delete("logos/a.png")
    storage.delete("vide.txt")
    storage.delete("justificatifs/2026/12/b.pdf")
    storage.save("justificatifs/2026/12/b.pdf", ContentFile(b"newer"))
    call_command("restore_files", str(archive))
    assert _read(storage, "logos/a.png") == b"logo"
    assert _read(storage, "vide.txt") == b""
    assert _read(storage, "justificatifs/2026/12/b.pdf") == b"newer"  # kept
    call_command("restore_files", str(archive), overwrite=True)
    assert {name: _read(storage, name) for name in FILES} == FILES


def test_old_archives_go_and_database_dumps_stay(storage, folder):
    old = [folder / "pointqr-fichiers-2020-01-01_0200.tar.gz", folder / "pointqr-2020.dump"]
    for path in old:
        path.write_bytes(b"x")
        os.utime(path, (time.time() - 20 * 86400,) * 2)
    call_command("backup_files", to=str(folder))
    assert [path.exists() for path in old] == [False, True]


def test_a_failed_backup_leaves_nothing_behind(storage, folder, monkeypatch):
    def broken(*args, **kwargs):
        raise OSError("storage unreachable")

    monkeypatch.setattr(type(storage), "open", broken)
    with pytest.raises(OSError, match="unreachable"):
        call_command("backup_files", to=str(folder))
    assert list(folder.iterdir()) == []
