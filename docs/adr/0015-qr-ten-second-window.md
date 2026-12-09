# ADR-0015 — QR renouvelé toutes les 10 secondes, valable 30 secondes

- Statut : accepté
- Date : 2026-12-09
- Modifie : ADR-0005 (durée de la fenêtre et fenêtres acceptées)

## Contexte
Avec des fenêtres de 30 s et l'acceptation de la fenêtre précédente, une photo du QR restait
utilisable jusqu'à 60 s. Le porteur du projet veut un QR qui change plus souvent. Une fenêtre de
10 s acceptée seule (ou avec la précédente) refuserait de vrais agents : réseau 3G lent, téléphone
d'entrée de gamme, borne dont l'horloge dérive de quelques secondes.

## Décision
- `window = floor(unix_time / 10)` : le QR de borne (mode A) et le QR personnel (mode B) changent
  toutes les 10 s.
- Le serveur accepte la fenêtre courante et les **deux précédentes** (`ACCEPTED_WINDOWS = 3`) :
  un QR est valable 30 s au plus après son apparition. Une fenêtre future est refusée.
- Le format du jeton, la signature et l'anti-rejeu (TTL 90 s, supérieur aux 30 s) ne changent pas.
- La durée n'est pas paramétrable par l'entreprise (RG-16).

## Conséquences
- Une photo du QR est inutilisable après 30 s au plus, contre 60 s auparavant (O3).
- La tolérance au réseau et à la dérive d'horloge reste de 20 à 30 s, comme avant.
- Un QR fixe affiché pendant le passage d'une fenêtre à l'autre reste lisible : l'agent qui scanne
  pendant l'animation de renouvellement n'est pas refusé.
