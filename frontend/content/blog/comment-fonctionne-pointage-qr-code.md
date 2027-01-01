---
title: Comment fonctionne le pointage par QR code ?
seoTitle: Comment fonctionne le pointage par QR code ?
description: QR fixe ou dynamique, heure du serveur, position, mode hors ligne : ce qui se passe entre le scan et l’enregistrement, expliqué sans jargon.
excerpt: Entre le moment où l’employé vise l’écran et celui où son heure est enregistrée, plusieurs contrôles ont lieu. Les voici, sans jargon.
published: 2027-01-01
updated: 2027-01-01
---

Un QR code n’est qu’un texte écrit sous forme de carrés. Il ne sait rien, ne vérifie rien et se photographie en une seconde. Tout l’intérêt d’un système de pointage est donc dans ce qui se passe autour de lui.

## QR fixe et QR dynamique : la différence qui change tout

Un **QR fixe** est imprimé une fois et reste le même. C’est pratique, mais une photo de l’affiche fonctionne aussi bien que l’affiche. Seul, il ne prouve pas que la personne est devant la porte.

Un **QR dynamique** est affiché sur un écran et change sans arrêt. Chez PointQR, un nouveau code apparaît toutes les 10 secondes. Il contient la référence de la borne et un repère de temps, protégés par une signature que seul le serveur peut vérifier. On ne peut ni le fabriquer, ni le modifier.

![](shot:borne-qr)

## Les quatre contrôles après le scan

L’employé vise l’écran. Son téléphone lit le code et l’envoie au serveur. Là, quatre questions se suivent.

### 1. Le code est-il authentique et récent ?

Le serveur vérifie la signature, puis l’âge du code. Passé 30 secondes environ, il est refusé. Ces quelques secondes de marge laissent le temps de scanner quand la connexion est lente.

### 2. Est-ce le bon téléphone ?

Chaque employé active un appareil, une seule fois. Connaître le mot de passe d’un collègue ne suffit donc pas à pointer pour lui.

### 3. L’employé est-il sur place ?

Le téléphone transmet sa position au moment du scan. Le serveur mesure la distance jusqu’au site et la compare au rayon autorisé. Le GPS est moins précis à l’intérieur d’un bâtiment : mieux vaut un rayon de 150 mètres qui fonctionne qu’un rayon de 20 mètres qui bloque tout le monde.

### 4. Est-ce un doublon ?

Deux scans à moins de deux minutes d’intervalle ne comptent qu’une fois. Cela évite qu’un employé pressé enregistre une entrée et une sortie d’affilée.

Si tout est bon, le pointage est enregistré. L’ensemble ne prend que quelques instants.

## Quelle heure est enregistrée ?

Celle du serveur. C’est un détail qui a beaucoup d’effet : avancer ou reculer l’horloge du téléphone ne change rien. Deux employés qui pointent au même instant, sur deux sites différents, reçoivent la même heure.

## Et sans Internet ?

La question mérite d’être posée à tout fournisseur. Il y a deux cas.

**Le téléphone n’a pas de connexion.** L’application de PointQR affiche un QR personnel, lui aussi renouvelé toutes les 10 secondes. Les rôles s’inversent : c’est la borne qui lit le téléphone.

**La borne n’a plus de connexion.** Elle continue de lire les badges et les QR personnels, garde les passages en mémoire et les transmet au retour du réseau. Après 7 jours, un passage est trop ancien pour être accepté automatiquement.

## Les employés sans smartphone

Ils reçoivent une carte avec un QR code imprimé. La borne la lit avec sa caméra.

Il faut connaître la limite de ce mode : une carte se prête, comme une carte de badgeuse classique. Réservez-la à ceux qui en ont besoin et placez la borne à un endroit visible. Une carte perdue se remplace, et l’ancienne est aussitôt refusée.

## QR code, badge ou empreinte ?

| | QR dynamique | Carte de badgeuse | Empreinte |
|---|---|---|---|
| Matériel dédié | Non | Lecteur et cartes | Lecteur |
| Pointer pour un autre | Difficile | Possible | Difficile |
| Mains sales ou mouillées | Sans effet | Sans effet | Peut gêner la lecture |
| Donnée biométrique | Non | Non | Oui |
| Remplacement en cas de perte | Nouvel appareil à activer | Nouvelle carte | Sans objet |

En Côte d’Ivoire, la dernière colonne ajoute une démarche : les données biométriques demandent une autorisation préalable de l’ARTCI.

## Ce que le système ne voit pas

Un pointage par QR code enregistre des passages. Il ne sait pas ce que fait l’employé ensuite, et c’est volontaire. Chez PointQR, la position n’est lue qu’au moment du scan.

Aucun système n’est parfait. Deux personnes vraiment décidées à tricher ensemble chercheront toujours. L’objectif est de rendre la triche plus compliquée que la ponctualité, et de garder une trace de chaque tentative refusée.

## Essayer en dix minutes

Ouvrez la borne sur un ordinateur, scannez avec votre téléphone, puis tentez de pointer avec une photo du code prise une minute plus tôt. C’est la meilleure démonstration possible. La page [pointage par QR code](/pointage-qr-code) présente les quatre modes, et vous pouvez [installer l’application](/installer) depuis votre navigateur.
