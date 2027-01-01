import type { Article } from '../article';

/** Written by `npm run content`: do not edit by hand. */
export const ARTICLES: readonly Article[] = [
  {
    slug: 'abandonner-feuilles-presence-papier',
    excerpt:
      'La feuille d’émargement ne coûte presque rien à imprimer. Son vrai prix est ailleurs. Un calcul simple pour savoir si elle vous suffit encore.',
    minutes: 3,
    seo: {
      path: 'blog/abandonner-feuilles-presence-papier',
      label: 'Pourquoi abandonner les feuilles de présence papier ?',
      title: 'Feuille de présence papier : pourquoi l’abandonner ?',
      description:
        'Ce que coûte vraiment une feuille de présence papier, les cas où elle suffit encore, et un calcul simple pour décider si vous devez changer.',
      published: '2027-01-01',
      updated: '2027-01-01',
      image: '/og/abandonner-feuilles-presence-papier.png',
    },
    load: () => import('./abandonner-feuilles-presence-papier').then((m) => m.BODY),
  },
  {
    slug: 'choisir-logiciel-gestion-presences',
    excerpt:
      'Tous les logiciels de présence se ressemblent sur une page de vente. Douze questions qui les séparent, et une grille à remplir pendant l’essai.',
    minutes: 3,
    seo: {
      path: 'blog/choisir-logiciel-gestion-presences',
      label: 'Quel logiciel choisir pour gérer les présences de son personnel ?',
      title: 'Quel logiciel choisir pour gérer les présences ?',
      description:
        'Douze questions à poser avant d’acheter un logiciel de gestion des présences, les coûts cachés à repérer et une grille pour comparer les offres.',
      published: '2027-01-01',
      updated: '2027-01-01',
      image: '/og/choisir-logiciel-gestion-presences.png',
    },
    load: () => import('./choisir-logiciel-gestion-presences').then((m) => m.BODY),
  },
  {
    slug: 'comment-fonctionne-pointage-qr-code',
    excerpt:
      'Entre le moment où l’employé vise l’écran et celui où son heure est enregistrée, plusieurs contrôles ont lieu. Les voici, sans jargon.',
    minutes: 4,
    seo: {
      path: 'blog/comment-fonctionne-pointage-qr-code',
      label: 'Comment fonctionne le pointage par QR code ?',
      title: 'Comment fonctionne le pointage par QR code ?',
      description:
        'QR fixe ou dynamique, heure du serveur, position, mode hors ligne : ce qui se passe entre le scan et l’enregistrement, expliqué sans jargon.',
      published: '2027-01-01',
      updated: '2027-01-01',
      image: '/og/comment-fonctionne-pointage-qr-code.png',
    },
    load: () => import('./comment-fonctionne-pointage-qr-code').then((m) => m.BODY),
  },
  {
    slug: 'controler-retards-absences-employes',
    excerpt:
      'Fixer une tolérance, distinguer l’accident de l’habitude, répondre vite aux justificatifs. Une méthode pour agir sans transformer l’entreprise en commissariat.',
    minutes: 3,
    seo: {
      path: 'blog/controler-retards-absences-employes',
      label: 'Comment contrôler les retards et absences de ses employés ?',
      title: 'Contrôler les retards et absences de ses employés',
      description:
        'Fixer une tolérance juste, lire les retards sans se tromper, traiter les justificatifs et parler à un employé souvent en retard : guide pratique.',
      published: '2027-01-01',
      updated: '2027-01-01',
      image: '/og/controler-retards-absences-employes.png',
    },
    load: () => import('./controler-retards-absences-employes').then((m) => m.BODY),
  },
  {
    slug: 'digitaliser-pointage-employes-cote-d-ivoire',
    excerpt:
      'Passer du cahier au téléphone ne se fait pas en achetant un logiciel. Six étapes, dans l’ordre, avec les points de droit à régler avant de commencer.',
    minutes: 4,
    seo: {
      path: 'blog/digitaliser-pointage-employes-cote-d-ivoire',
      label: 'Comment digitaliser le pointage des employés en Côte d’Ivoire ?',
      title: 'Digitaliser le pointage des employés en Côte d’Ivoire',
      description:
        'Méthode en six étapes pour passer du cahier au pointage numérique en Côte d’Ivoire, avec les règles sur les données et les erreurs à éviter.',
      published: '2027-01-01',
      updated: '2027-01-01',
      image: '/og/digitaliser-pointage-employes-cote-d-ivoire.png',
    },
    load: () => import('./digitaliser-pointage-employes-cote-d-ivoire').then((m) => m.BODY),
  },
  {
    slug: 'suivi-presences-temps-reel',
    excerpt:
      'Savoir à 8 h qui manque n’a rien à voir avec le découvrir le 30 du mois. Cinq décisions qui deviennent possibles, et un piège à éviter.',
    minutes: 3,
    seo: {
      path: 'blog/suivi-presences-temps-reel',
      label: 'Les avantages du suivi des présences en temps réel',
      title: 'Suivi des présences en temps réel : les avantages',
      description:
        'Ce que change une présence visible à 8 h plutôt qu’à la fin du mois : remplacer un absent, ouvrir un site à l’heure, compter en cas d’évacuation.',
      published: '2027-01-01',
      updated: '2027-01-01',
      image: '/og/suivi-presences-temps-reel.png',
    },
    load: () => import('./suivi-presences-temps-reel').then((m) => m.BODY),
  },
];
