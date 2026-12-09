# PointQR — frontend

Application Angular 22 (PWA installable) : site vitrine, back-office, borne et espace agent.
Ce dossier ne lit rien dans `backend/` : il parle à l'API en HTTP et génère son client typé depuis
sa propre copie du contrat, `openapi.yaml`.

## Lancer seul

Prérequis : Node 24 ou plus.

```powershell
npm ci
npm start            # http://localhost:4200, /api et /ws relayés vers http://127.0.0.1:8000
```

L'adresse de l'API en développement se règle dans `proxy.conf.json`.

## Vérifier

```powershell
npm run lint ; npm run format:check ; npm run typecheck
npm test -- --watch=false
npm run build
```

## Client d'API

`src/app/api/` est généré : ne le modifiez pas à la main. Pour suivre une nouvelle version du
contrat, copiez `backend/openapi.yaml` dans `openapi.yaml` puis lancez `npm run api:generate`
(`tasks.ps1 client` fait les deux).

Image Docker : `docker build frontend` (contexte limité à ce dossier, servie par nginx).
