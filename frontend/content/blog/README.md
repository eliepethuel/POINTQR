# Articles du blog

Un fichier Markdown par article. Le nom du fichier est l'adresse : `mon-article.md` devient `/blog/mon-article`.

```
---
title: Le titre affiché sur la page (H1)
seoTitle: Le titre dans Google, 60 caractères au plus
description: Le résumé dans Google, 155 caractères au plus
excerpt: Deux phrases pour la liste du blog
published: 2027-01-01
updated: 2027-01-01
---
```

1. Commencer par une question réelle de lecteur, et vérifier qu'aucun article n'y répond déjà.
2. Écrire avec des `##` et des `###`. Le sommaire se fait tout seul.
3. Lier au moins deux pages du site : `[tarifs](/tarifs)`. Une adresse inconnue arrête la construction.
4. Montrer un écran de PointQR : `![](shot:tableau-de-bord)`. Noms disponibles : `src/app/site/page-content.ts`.
5. Lancer `npm run content`, puis `npm start` pour relire.
6. Image de partage : `npm run content:og`.

Aucun chiffre sans source, aucun client ou témoignage inventé, aucune fonction qui n'existe pas.
