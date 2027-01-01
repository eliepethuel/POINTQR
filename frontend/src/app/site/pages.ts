import type { Seo } from '../core/seo/seo';

/**
 * The public pages, each for one search intent. Single source of the routes, the head of the
 * pages, the prerendering and the sitemap (scripts/build-content.mjs). The articles of the blog
 * are added from content/blog.
 */
export const PAGES = {
  home: {
    path: '',
    label: 'Accueil',
    title: 'PointQR : pointage et présences du personnel par QR code',
    description:
      'Remplacez la feuille d’émargement par un pointage par QR code : présences en direct, retards, absences et rapports du mois. Gratuit jusqu’à 5 employés.',
    updated: '2027-01-01',
  },
  software: {
    path: 'logiciel-de-pointage',
    label: 'Logiciel de pointage',
    title: 'Logiciel de pointage en Côte d’Ivoire | PointQR',
    description:
      'Logiciel de pointage des employés conçu à Abidjan : sans badgeuse ni biométrie, prix en francs CFA, essai de 14 jours sans carte bancaire.',
    updated: '2027-01-01',
  },
  qr: {
    path: 'pointage-qr-code',
    label: 'Pointage par QR code',
    title: 'Pointage par QR code des employés, sans badgeuse | PointQR',
    description:
      'Un QR code qui change toutes les 10 secondes, lu par le téléphone de l’employé et daté par le serveur. Badge imprimé pour ceux qui n’ont pas de smartphone.',
    updated: '2027-01-01',
  },
  attendance: {
    path: 'gestion-des-presences',
    label: 'Gestion des présences',
    title: 'Gestion des présences, retards et absences | PointQR',
    description:
      'Suivez présences, retards et absences du personnel en direct, traitez les justificatifs et préparez les éléments de paie du mois en Excel ou PDF.',
    updated: '2027-01-01',
  },
  features: {
    path: 'fonctionnalites',
    label: 'Fonctionnalités',
    title: 'Fonctionnalités du logiciel de présence | PointQR',
    description:
      'Borne QR, application employé, horaires de jour et de nuit, multi-sites, demandes, rapports Excel et PDF, rôles : toutes les fonctions de PointQR.',
    updated: '2027-01-01',
  },
  pricing: {
    path: 'tarifs',
    label: 'Tarifs',
    title: 'Tarifs du logiciel de pointage en francs CFA | PointQR',
    description:
      'Gratuit jusqu’à 5 employés, puis un prix fixe selon la taille de l’équipe. Tarifs en francs CFA, bornes illimitées, 14 jours d’essai sans carte bancaire.',
    updated: '2027-01-01',
  },
  companies: {
    path: 'entreprises',
    label: 'Entreprises',
    title: 'Pointage des employés pour PME et entreprises | PointQR',
    description:
      'Bureaux, commerces, dépôts, chantiers : suivez les présences de chaque site depuis un seul espace, sans acheter de badgeuse pour chaque porte.',
    updated: '2027-01-01',
  },
  schools: {
    path: 'etablissements-scolaires',
    label: 'Établissements scolaires',
    title: 'Pointage du personnel pour les écoles | PointQR',
    description:
      'Suivez les présences des enseignants et du personnel administratif. Tarifs Éducation facturés à l’année scolaire, sans badgeuse ni biométrie.',
    updated: '2027-01-01',
  },
  about: {
    path: 'a-propos',
    label: 'À propos',
    title: 'À propos de PointQR, le pointage conçu à Abidjan',
    description:
      'Pourquoi PointQR existe, ce que nous refusons de faire (biométrie, suivi des déplacements) et comment nous protégeons les données de chaque entreprise.',
    updated: '2027-01-01',
  },
  blog: {
    path: 'blog',
    label: 'Blog',
    title: 'Blog : pointage, présences et gestion du personnel | PointQR',
    description:
      'Conseils pratiques pour suivre les présences, réduire les retards et préparer la paie dans les entreprises et les écoles de Côte d’Ivoire.',
    updated: '2027-01-01',
  },
  contact: {
    path: 'contact',
    label: 'Contact',
    title: 'Contact et démonstration | PointQR',
    description:
      'Demandez une démonstration de PointQR, un devis ou posez votre question : notre équipe vous répond par e-mail ou par téléphone.',
    updated: '2027-01-01',
  },
  signup: {
    path: 'inscription',
    label: 'Créer mon entreprise',
    title: 'Créer mon entreprise : essai gratuit de 14 jours | PointQR',
    description:
      'Créez votre espace PointQR en quelques minutes : 14 jours d’essai de toutes les fonctions, sans carte bancaire, puis gratuit jusqu’à 5 employés.',
    updated: '2027-01-01',
  },
  install: {
    path: 'installer',
    label: 'Installer l’application',
    title: 'Installer PointQR sur iPhone, Android ou ordinateur',
    description:
      'Ajoutez PointQR à l’écran d’accueil de votre téléphone ou de votre ordinateur, depuis le navigateur, sans passer par un magasin d’applications.',
    updated: '2027-01-01',
  },
  terms: {
    path: 'cgu',
    label: 'Conditions générales',
    title: 'Conditions générales d’utilisation | PointQR',
    description:
      'Les règles d’utilisation de PointQR : compte, abonnement, responsabilités de l’entreprise cliente et de PointQR, résiliation.',
    updated: '2026-12-22',
  },
  dpa: {
    path: 'traitement-des-donnees',
    label: 'Traitement des données',
    title: 'Contrat de traitement des données | PointQR',
    description:
      'Les engagements de PointQR lorsqu’il traite les données des employés pour le compte de votre organisation.',
    updated: '2026-12-22',
  },
  privacy: {
    path: 'confidentialite',
    label: 'Confidentialité',
    title: 'Politique de confidentialité | PointQR',
    description:
      'Les données que PointQR collecte, à quoi elles servent, où elles sont hébergées et combien de temps elles sont conservées.',
    updated: '2026-12-22',
  },
} as const satisfies Record<string, Seo>;

export type PageKey = keyof typeof PAGES;
