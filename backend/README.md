# PointQR — backend

API Django 5.2 LTS (DRF, Channels, Celery) sur PostgreSQL 16 avec Row Level Security.
Ce dossier ne dépend pas du frontend : il publie le contrat d'API `openapi.yaml`.

## Lancer seul

Prérequis : [uv](https://docs.astral.sh/uv/), PostgreSQL 16, un serveur compatible Redis, et le
fichier `.env` à la racine du dépôt (`tasks.ps1 env`).

```powershell
uv sync --frozen
uv run python manage.py migrate          # avec le rôle propriétaire : tasks.ps1 migrate
uv run uvicorn config.asgi:application --port 8000
uv run celery -A config worker -l info   # tâches de fond
```

Documentation interactive de l'API : http://localhost:8000/api/docs/

## Vérifier

```powershell
uv run ruff check . ; uv run ruff format --check . ; uv run mypy .
uv run pytest                              # avec le rôle propriétaire : tasks.ps1 test-back
uv run python manage.py spectacular --file openapi.yaml --validate
```

Après un changement d'API, publiez le contrat (`openapi.yaml`) ; côté frontend,
`tasks.ps1 client` en copie la nouvelle version et régénère le client.

Image Docker : `docker build backend` (contexte limité à ce dossier).
