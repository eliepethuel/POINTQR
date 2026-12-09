# PointQR — tests de bout en bout

Playwright pilote l'application dans un vrai navigateur, sur toute la pile lancée (API, borne,
espace agent, back-office). Ces tests sont à part : ils ne font partie ni du backend ni du
frontend.

```powershell
npm ci
npx playwright test        # pile native sur http://localhost:4200 (tasks.ps1 dev)
```

Contre la pile Docker, depuis ce dossier :

```bash
E2E_BASE_URL=http://localhost:8080 \
E2E_PREPARE="docker compose exec -T -e POINTQR_E2E=1 backend python manage.py e2e_prepare" \
E2E_PREPARE_CWD=.. npx playwright test
```

Les données de test sont créées au démarrage par la commande `e2e_prepare` du backend.
