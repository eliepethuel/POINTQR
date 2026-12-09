# PointQR — le projet de A à Z

Ce document présente PointQR dans son ensemble : le besoin, les utilisateurs, les parcours métier, l'architecture, la sécurité, l'état des fonctionnalités, le lancement et les tests. Il complète le [README](../README.md), le [guide de démarrage](DEMARRAGE.md), le [guide utilisateur](GUIDE_UTILISATEUR.md), le [plan](PLAN.md) et le [backlog](BACKLOG.md).

> PointQR est une plateforme de gestion du temps de travail par QR code. Le serveur fixe l'heure du pointage. Le projet vise les administrations et entreprises, notamment en Côte d'Ivoire, et ne collecte pas de données biométriques.

## 1. Le besoin

Une feuille de présence ou un pointage reposant sur l'heure déclarée par le salarié peut être falsifié, difficile à consolider et lent à vérifier. PointQR centralise les présences par entreprise, enregistre les pointages et les refus, applique les horaires, puis fournit aux responsables un suivi et des rapports.

Les règles essentielles sont :

- l'heure officielle est celle du serveur, pas celle du téléphone;
- chaque QR dynamique est signé et expire rapidement;
- les pointages restent traçables et ne sont pas modifiés en place;
- les données des entreprises sont isolées au niveau de PostgreSQL;
- chaque refus est conservé avec son motif afin qu'il puisse être audité.

## 2. Les utilisateurs

| Rôle                                  | Utilisation principale                                                                                       |
| ------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| Administrateur d'entreprise           | Configure l'entreprise, les sites, horaires, bornes, agents, comptes et paramètres.                          |
| Gestionnaire RH                       | Suit les présences, examine les anomalies, traite les demandes, génère les rapports et clôture les périodes. |
| Manager                               | Consulte le périmètre de son équipe et participe aux validations.                                            |
| Auditeur                              | Consulte les données autorisées et le journal d'audit sans effectuer d'actions de gestion.                   |
| Agent                                 | Pointe, consulte son historique et soumet des demandes.                                                      |
| Équipe PointQR (super-administrateur) | Gère les entreprises, abonnements et opérations de plateforme.                                               |
| Borne                                 | Appareil applicatif associé à un site, appairé et authentifié séparément des comptes humains.                |

Un utilisateur peut détenir plusieurs rôles. Les guards Angular améliorent l'ergonomie, mais les permissions sont aussi vérifiées par l'API.

## 3. Ce que l'application permet

### Organisation et configuration

- Gérer les entreprises et leurs paramètres, les abonnements et la marque visuelle.
- Créer des sites avec coordonnées GPS et rayon de présence.
- Gérer les unités organisationnelles et les agents, individuellement ou par import.
- Définir les horaires, exceptions, jours fériés, affectations et clôtures de périodes.
- Créer des utilisateurs, attribuer des rôles et gérer les changements d'appareil.

### Pointage

Le produit comporte quatre modes :

| Mode | Fonctionnement                                                                              |
| ---- | ------------------------------------------------------------------------------------------- |
| A    | La borne affiche un QR dynamique; l'agent le scanne avec son téléphone.                     |
| B    | Le téléphone de l'agent affiche son QR personnel dynamique; la borne le scanne.             |
| C    | La borne scanne le badge imprimé de l'agent.                                                |
| D    | L'agent scanne un QR imprimé associé au site, sans borne. Ce mode est de confiance moyenne. |

Les bornes peuvent conserver des pointages de badge hors ligne dans leur file locale et les transmettre ensuite par lots idempotents. Le lot est associé à des identifiants client pour éviter de créer de nouveaux pointages lors d'un renvoi.

### Calcul des journées

Le moteur de règles calcule notamment les entrées/sorties, retards et tolérances, départs anticipés, pauses lorsqu'elles sont activées, postes de nuit, absences, journées incomplètes, jours fériés et heures supplémentaires. Les journées calculées peuvent être recalculées depuis les pointages sources.

Les règles sont implémentées dans `backend/apps/attendance/rules.py` et `backend/apps/attendance/workdays.py`; leurs tests donnent les cas exacts qui font foi.

### Demandes, rapports et suivi

- Les agents peuvent soumettre des demandes de justification ou de correction.
- Les managers et les RH peuvent valider selon le circuit configuré.
- Une correction ajoute une ligne reliée au pointage initial; elle ne réécrit pas la preuve d'origine.
- Les rapports sont générés en tâche de fond et peuvent inclure des exports Excel, CSV ou PDF.
- Le tableau de bord expose les indicateurs, anomalies et événements temps réel.
- Les actions importantes sont inscrites dans un journal d'audit consultable.

## 4. Parcours de pointage, de bout en bout

1. Un administrateur crée un site, définit son rayon et crée une borne.
2. La borne est appairée avec un code temporaire et reçoit une clé secrète.
3. Le RH crée ou importe un agent, puis lui envoie une invitation d'activation à usage unique.
4. L'agent active son compte, choisit son mot de passe et lie son téléphone. Un changement ultérieur passe par une demande à faire approuver.
5. L'agent scanne le QR de la borne, ou la borne scanne le QR/badge de l'agent selon le mode.
6. L'API vérifie le contexte d'entreprise, l'agent, le jeton, l'appareil, la position et les autres contrôles configurés.
7. Le pointage accepté ou refusé est enregistré. Un pointage accepté met à jour la journée et peut produire un événement temps réel.
8. Les responsables consultent le résultat, traitent les demandes et génèrent leurs rapports.

Le pipeline principal est dans `backend/apps/attendance/services.py`. Les règles sont ordonnées afin de conserver un motif principal et, dans certains cas, des motifs complémentaires.

## 5. Contrôles de pointage et limites honnêtes

Les contrôles backend comprennent la signature et l'expiration des QR, la révocation d'une borne, la protection contre le rejeu, la liaison appareil-agent, l'activité de l'entreprise et de l'agent, le rayon géographique, le délai de précision GPS lorsqu'il est transmis, les doublons et l'idempotence des synchronisations hors ligne.

La précision GPS transmise est refusée si elle dépasse le rayon du site. Une valeur d'exactitude absente n'est pas équivalente à une preuve d'exactitude : la PWA ne peut pas attester que les coordonnées ou cette valeur n'ont pas été falsifiées.

**Limites de la PWA :** un navigateur ne peut pas certifier l'absence de GPS simulé et ne fournit pas à l'application le SSID utilisé par le téléphone. La PWA ne transmet donc pas de preuve Wi-Fi. Le réglage permettant d'exiger le Wi-Fi ne peut pas être activé depuis l'interface actuelle; s'il était déjà actif, il doit être désactivé pour utiliser normalement le pointage web. Ces contrôles ne doivent pas être présentés comme une garantie anti-fraude du navigateur.

Le contrôle `mock_location` existe dans le contrat API, mais le client web n'envoie pas de détection native. La détection dédiée au système Android relève du backlog mobile.

## 6. Architecture technique

```text
Navigateur / PWA Angular
        │ HTTP JSON et WebSocket
        ▼
Nginx (pile Docker) ou proxy Angular (développement)
        │
        ▼
Django ASGI + Django REST Framework + Channels
        ├── PostgreSQL 16 : données métier, transactions et RLS
        ├── Garnet local / Redis : cache, anti-rejeu, broker et temps réel
        ├── Celery worker + beat : travaux asynchrones et tâches planifiées
        └── Stockage local ou S3 compatible : rapports et pièces jointes
```

### Backend

- Python 3.13, Django 5.2 LTS et Django REST Framework.
- `drf-spectacular` produit le contrat OpenAPI.
- Uvicorn sert l'application ASGI; Channels fournit les WebSockets.
- Celery exécute les rapports et les traitements planifiés.
- `backend/config/settings/` sépare les paramètres communs, développement, tests et production.
- Les applications métier se trouvent dans `backend/apps/`; les utilitaires transversaux dans `backend/common/`.

Principales applications : `accounts`, `tenancy`, `organization`, `schedules`, `kiosks`, `attendance`, `requests_app`, `reports`, `audit`, `notifications` et `system`.

### Frontend

- Angular standalone, avec routage, composants différés, signals et mode zoneless.
- Tailwind CSS 4 pour les styles; GSAP, ECharts, Leaflet et Lottie pour des fonctions spécialisées.
- Le français est la langue actuelle de l'interface.
- `frontend/src/app/api/` est généré depuis OpenAPI avec `ng-openapi-gen`; ne pas modifier ces fichiers à la main.
- L'application est une SPA/PWA : site public, back-office, borne et espace agent partagent le même frontend.

### Données et stockage

Les entités majeures sont l'entreprise, les utilisateurs et leurs rôles, les agents, sites, unités, horaires, appareils, bornes, pointages, journées calculées, demandes, décisions, rapports, notifications et journaux d'audit.

Les pointages et événements d'audit sont protégés comme données append-only au niveau de la base. Les pièces jointes et rapports peuvent utiliser un stockage S3-compatible; la composition Docker inclut SeaweedFS. En développement natif, les médias sont stockés localement.

## 7. Multi-entreprise et sécurité

### Isolation par tenant

Chaque requête résout l'entreprise à partir du contexte d'authentification ou de l'hôte, puis ouvre une transaction configurée pour ce tenant. Deux protections sont combinées : filtrage ORM et Row Level Security (RLS) PostgreSQL. Les politiques sont forcées sur les tables tenant. Le rôle d'exécution de l'application n'est ni superutilisateur ni `BYPASSRLS`.

Le périmètre est transactionnel (`set_config` local à la transaction), ce qui évite de laisser le tenant d'une requête sur une connexion réutilisée par le pool. Les tests de `backend/apps/tenancy/tests/test_rls.py` vérifient les politiques et l'isolement via SQL brut.

### Authentification et API

- Mots de passe stockés avec Argon2, avec PBKDF2 comme autre algorithme configuré.
- JWT d'accès court et refresh rotatif en cookie HttpOnly; les anciens refresh sont révoqués.
- TOTP obligatoire pour l'administrateur d'entreprise, les RH et le super-administrateur.
- Verrouillage après plusieurs échecs de connexion et limitation du débit des requêtes sensibles.
- Erreurs API au format Problem Details (RFC 7807).
- Secrets de borne et clés sensibles chiffrés au repos par une clé Fernet configurée.
- En production, les paramètres Django activent les protections TLS, HSTS, cookies sécurisés et les en-têtes HTTP correspondants. La composition locale désactive la redirection TLS parce qu'elle sert HTTP en local.

Ces mécanismes et leurs tests réduisent le risque; ils ne remplacent pas un audit de sécurité ni un test d'intrusion tiers, qui figurent au backlog.

## 8. Interfaces et routes principales

| URL           | Fonction                                                                                                            |
| ------------- | ------------------------------------------------------------------------------------------------------------------- |
| `/`           | Site public et présentation.                                                                                        |
| `/connexion`  | Connexion et étapes MFA.                                                                                            |
| `/activation` | Activation d'un compte agent invité.                                                                                |
| `/app/...`    | Back-office : tableau de bord, pointages, agents, sites, horaires, bornes, demandes, rapports, audit et paramètres. |
| `/agent`      | Application de pointage et historique de l'agent.                                                                   |
| `/kiosk`      | Appairage et interface de borne.                                                                                    |
| `/plateforme` | Espace super-administrateur PointQR.                                                                                |
| `/api/docs/`  | Swagger/OpenAPI dans le backend.                                                                                    |

Les routes Angular sont déclarées dans `frontend/src/app/app.routes.ts`. Les permissions d'accès aux ressources restent décidées côté serveur.

## 9. Installation et démarrage

### Prérequis natifs

- Windows : PowerShell, `uv`, Node.js 22.22+ ou 24+, PostgreSQL 16 et Garnet.
- Linux/macOS : `uv`, Node.js, PostgreSQL 16 et Redis 7.
- Le fichier `.env` contient les secrets et URLs. Le générer avec `tasks.ps1 env` ou `make env`.

### Windows

Depuis la racine du dépôt, dans PowerShell :

```powershell
.\tasks.ps1 env
.\tasks.ps1 db-init
.\tasks.ps1 install
.\tasks.ps1 migrate
.\tasks.ps1 seed
.\tasks.ps1 dev
```

`db-init` demande le mot de passe du superutilisateur PostgreSQL. `dev` démarre Garnet, API, worker Celery, beat et frontend dans des fenêtres séparées.

### Docker

Docker Desktop doit être installé et démarré. La pile inclut PostgreSQL, Redis, SeaweedFS, Mailpit, migrations, API, worker, beat et frontend/nginx.

```powershell
.\tasks.ps1 env
.\tasks.ps1 docker-up
.\tasks.ps1 docker-seed
```

Ouvrir `http://localhost:8080`; Mailpit est sur `http://localhost:8025`. Le build Docker peut demander plusieurs gigaoctets d'espace. Les volumes sont conservés par `docker-down`; leur suppression est une opération distincte et destructive.

Pour le détail pas à pas, voir [DEMARRAGE.md](DEMARRAGE.md). Les identifiants fictifs de démonstration et la procédure TOTP sont dans le [README](../README.md).

## 10. Vérifier le projet

Depuis la racine Windows :

```powershell
.\tasks.ps1 test        # pytest backend + Vitest frontend
.\tasks.ps1 lint        # Ruff, mypy, ESLint et Prettier
.\tasks.ps1 openapi     # exporter et valider le schéma API
.\tasks.ps1 client      # régénérer le schéma et le client Angular
.\tasks.ps1 e2e          # Playwright, avec la pile lancée
```

Contrôles frontend supplémentaires exécutés par la CI :

```powershell
cd frontend
npm run typecheck
npm run build
```

Le backend de test utilise PostgreSQL et le rôle propriétaire car pytest crée une base de test. Pour lancer les E2E, la pile complète doit répondre; les tests préparent leur propre jeu de données et simulent la caméra par une vidéo de canvas.

La CI GitHub couvre en outre le contrôle Django de production, la synchronisation OpenAPI, le smoke test Docker, l'absence de privilège RLS du compte runtime, le worker Celery, le stockage S3 et les tests Playwright sur la pile conteneurisée.

### Scénarios métier à essayer

- Connexion agent, activation et liaison d'un téléphone.
- Appairage d'une borne et scan d'un QR valide.
- QR expiré, QR rejoué, appareil différent et position hors zone.
- Demande de correction, décision RH et conservation de l'original.
- Import d'agents, consultation du tableau de bord et génération d'un rapport.
- Isolation : un utilisateur d'une entreprise ne doit jamais lire les données d'une autre.

Les scénarios de recette R1 à R10 et leurs fichiers de test sont répertoriés dans le [README](../README.md).

## 11. Carte du dépôt

| Chemin                     | Contenu                                                                     |
| -------------------------- | --------------------------------------------------------------------------- |
| `backend/apps/`            | Applications métier Django.                                                 |
| `backend/common/`          | Exceptions, pagination, chiffrement et fonctions communes.                  |
| `backend/config/`          | ASGI, URLs, Celery et paramètres par environnement.                         |
| `frontend/src/app/`        | Composants, routes, fonctionnalités, sécurité cliente et client API généré. |
| `frontend/e2e/`            | Parcours Playwright de bout en bout.                                        |
| `infra/postgres/`          | Création des rôles PostgreSQL et initialisation Docker.                     |
| `infra/locust/`            | Scénario de charge R10.                                                     |
| `infra/scripts/`           | Initialisation d'environnement et smoke tests Docker.                       |
| `docs/adr/`                | Décisions d'architecture numérotées.                                        |
| `tasks.ps1` / `Makefile`   | Commandes de développement Windows et Linux/macOS/CI.                       |
| `.github/workflows/ci.yml` | Pipeline de validation continue.                                            |

## 12. Livré, limites et suite

Le dépôt comprend l'API, le frontend PWA multi-espace, les règles de pointage, la gestion multi-entreprise, les tests backend/frontend/E2E, la documentation, la CI et la pile Docker. Les tickets PQR-011 (conteneurisation) et PQR-012 (stockage S3 de la pile) sont marqués faits dans le backlog.

Les éléments suivants sont explicitement hors du périmètre actuel ou restent à faire :

- applications Flutter natives et détection Android du faux GPS;
- congés et soldes, notifications SMS/WhatsApp et exports paie spécialisés;
- pointage en mission hors site, installation sur site et base dédiée grand compte;
- interface anglaise et test d'intrusion tiers;
- paiements en ligne, qui ne sont pas prévus dans le modèle actuel d'abonnement.

La PWA ne fournit pas de preuve anti-fraude GPS ou Wi-Fi matérielle. Une mise en production doit également prévoir les secrets de production, le TLS, sauvegardes/restauration, supervision, politiques de rétention et revue de sécurité.

**Sources de vérité :** le code et les migrations décrivent l'état implémenté; les ADR expliquent les choix; le README décrit les commandes et recettes; le guide utilisateur décrit les parcours. Le [PLAN.md](PLAN.md) conserve aussi des éléments historiques de conception et doit être lu comme un plan, pas comme un inventaire parfait du code courant.

## 13. Pour aller plus loin

- [Lancer le projet](DEMARRAGE.md)
- [Guide utilisateur](GUIDE_UTILISATEUR.md)
- [Plan de réalisation](PLAN.md)
- [Backlog](BACKLOG.md)
- [Mesures de performance](PERFORMANCE.md)
- [Décisions d'architecture](adr/)
