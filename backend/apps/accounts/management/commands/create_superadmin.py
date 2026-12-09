"""First account of the PointQR team (super-admin): asked interactively, never on the command line."""

import getpass
from typing import Any

from django.contrib.auth.password_validation import validate_password
from django.core.exceptions import ValidationError
from django.core.management.base import BaseCommand, CommandError
from django.db import transaction

from apps.accounts.models import User
from apps.audit.services import record
from apps.tenancy.context import tenant_context


class Command(BaseCommand):
    help = "Crée un compte de l'équipe PointQR (super-administrateur). Le mot de passe est demandé."

    def add_arguments(self, parser: Any) -> None:
        parser.add_argument("--username", help="Identifiant ; demandé s'il est absent.")
        parser.add_argument(
            "--role",
            choices=["superadmin", "support", "finance"],
            default="superadmin",
            help="Rôle dans l'équipe PointQR (EF-49) ; super-administrateur par défaut.",
        )

    def handle(self, *args: Any, **options: Any) -> None:
        username = (options.get("username") or input("Identifiant : ")).strip().lower()
        if not username:
            raise CommandError("Identifiant obligatoire.")
        if self._exists(username):
            raise CommandError(f"Le compte « {username} » existe déjà.")
        password = self._ask_password()
        display_name = input("Nom affiché (facultatif) : ").strip()
        # Accounts without a company are platform rows: row level security needs the platform scope.
        with transaction.atomic(), tenant_context(None, platform=True):
            if User.objects.filter(company__isnull=True, username=username).exists():
                raise CommandError(f"Le compte « {username} » existe déjà.")
            user = User.objects.create_superadmin(
                username, password, platform_role=options["role"], display_name=display_name
            )
            record(
                "user.superadmin_created",
                user,
                actor_label="create_superadmin",
                after={"role": options["role"]},
            )
        self.stdout.write(
            self.style.SUCCESS(
                f"Compte « {username} » créé. Connectez-vous sur /connexion en laissant le code "
                "entreprise vide : la double authentification sera configurée à la première connexion."
            )
        )

    @staticmethod
    def _exists(username: str) -> bool:
        with transaction.atomic(), tenant_context(None, platform=True):
            return User.objects.filter(company__isnull=True, username=username).exists()

    def _ask_password(self) -> str:
        for _ in range(3):
            password = getpass.getpass("Mot de passe : ")
            if password != getpass.getpass("Confirmez le mot de passe : "):
                self.stderr.write("Les deux mots de passe diffèrent.")
                continue
            try:
                validate_password(password)
            except ValidationError as exc:
                self.stderr.write(" ".join(exc.messages))
                continue
            return password
        raise CommandError("Mot de passe non défini.")
