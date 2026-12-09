import pytest
from django.core.management import call_command
from django.core.management.base import CommandError

from apps.accounts.models import User
from apps.tenancy.context import tenant_context

PASSWORD = "Une-phrase-assez-longue-2026"


def _answers(monkeypatch, inputs, passwords):
    inputs, passwords = iter(inputs), iter(passwords)
    monkeypatch.setattr("builtins.input", lambda _prompt="": next(inputs))
    monkeypatch.setattr("getpass.getpass", lambda _prompt="": next(passwords))


@pytest.mark.django_db
def test_creates_the_first_superadmin_from_prompts(monkeypatch):
    _answers(monkeypatch, ["Editeur", "Équipe PointQR"], [PASSWORD, PASSWORD])
    call_command("create_superadmin")
    with tenant_context(None, platform=True):
        user = User.objects.get(username="editeur")
    assert user.is_superadmin and user.company is None
    assert user.check_password(PASSWORD)
    assert user.mfa_required


@pytest.mark.django_db
def test_asks_again_for_a_weak_or_mismatched_password(monkeypatch):
    _answers(monkeypatch, ["editeur", ""], ["123", "123", PASSWORD, "autre", PASSWORD, PASSWORD])
    call_command("create_superadmin")
    with tenant_context(None, platform=True):
        assert User.objects.get(username="editeur").check_password(PASSWORD)


@pytest.mark.django_db
def test_refuses_an_existing_superadmin(monkeypatch):
    with tenant_context(None, platform=True):
        User.objects.create_superadmin("editeur", PASSWORD)
    _answers(monkeypatch, ["editeur"], [])
    with pytest.raises(CommandError):
        call_command("create_superadmin")
