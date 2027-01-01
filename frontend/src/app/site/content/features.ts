import { type PageContent, SHOTS } from '../page-content';

/** Intent: check what the product does, function by function. */
export const CONTENT: PageContent = {
  page: 'features',
  kicker: 'Tout PointQR',
  title: 'Les fonctionnalités, sans surprise',
  lead: 'La liste complète de ce que fait PointQR aujourd’hui, et de ce qu’il ne fait pas. Certaines fonctions dépendent de l’offre : le détail est sur la page [tarifs](/tarifs).',
  shot: SHOTS.reports,
  blocks: [
    {
      kind: 'cards',
      title: 'Pointer',
      cards: [
        {
          title: 'QR code dynamique',
          text: 'Un nouveau code toutes les 10 secondes, sur n’importe quel écran. [Voir comment ça marche](/pointage-qr-code).',
        },
        {
          title: 'Badge et QR personnel',
          text: 'Pour les employés sans smartphone ou sans connexion. Un badge perdu est remplacé et l’ancien cesse de fonctionner.',
        },
        {
          title: 'Zone du site',
          text: 'Un rayon réglable autour de chaque adresse, 150 mètres au départ.',
        },
        {
          title: 'Mode hors ligne de la borne',
          text: 'Les passages sont gardés pendant la coupure et transmis ensuite, jusqu’à 7 jours plus tard.',
        },
        {
          title: 'Pauses',
          text: 'Leur pointage s’active si vous en avez besoin. Sinon, une durée fixe est déduite.',
        },
        {
          title: 'Application de l’employé',
          text: 'Pointage, historique, demandes et notifications, sur iPhone, Android et ordinateur.',
        },
      ],
    },
    {
      kind: 'cards',
      title: 'Organiser',
      cards: [
        {
          title: 'Horaires de jour et de nuit',
          text: 'Tolérances, pauses, rotations et jours fériés. Un poste de nuit compte pour le jour où il commence.',
        },
        {
          title: 'Employés et services',
          text: 'Fiches, organigramme, import Excel ou CSV, invitations par e-mail, lien ou QR code.',
        },
        {
          title: 'Plusieurs sites',
          text: 'Chaque site a sa zone, ses bornes et ses employés. Le tableau de bord montre l’ensemble ou un seul site.',
        },
        {
          title: 'Rôles',
          text: 'Un administrateur principal, des administrateurs et des employés. Chacun voit ce qui le concerne.',
        },
      ],
    },
    {
      kind: 'cards',
      title: 'Suivre et décider',
      cards: [
        {
          title: 'Tableau de bord en direct',
          text: 'Présents, retards, absents et flux des arrivées, mis à jour à chaque pointage.',
        },
        {
          title: 'Demandes et justificatifs',
          text: 'Retard, absence, oubli, heures supplémentaires : envoyés par l’employé, décidés par un administrateur.',
        },
        {
          title: 'Rapports',
          text: 'Ponctualité et paie en Excel, feuilles mensuelles en PDF, pointages en CSV.',
        },
        {
          title: 'Envois automatiques',
          text: 'Les rapports choisis arrivent par e-mail à la fréquence voulue, dès l’offre Business.',
        },
        {
          title: 'Clôture du mois',
          text: 'Plus aucun changement possible après la paie, sauf réouverture motivée.',
        },
        {
          title: 'Logo et couleurs',
          text: 'Votre identité sur l’application et sur la borne, dès l’offre Business.',
        },
      ],
    },
    {
      kind: 'text',
      title: 'Ce qui protège vos données',
      paragraphs: ['La sécurité n’est pas une option payante. Dans toutes les offres :'],
      list: [
        'Chaque entreprise est isolée des autres, jusque dans la base de données.',
        'Les administrateurs se connectent avec une double authentification.',
        'Un pointage ne peut être ni modifié ni supprimé. Une correction s’ajoute à côté.',
        'Un journal garde les actions sensibles : qui, quoi, quand.',
        'Une sauvegarde est faite chaque jour.',
      ],
    },
    {
      kind: 'text',
      title: 'Ce que PointQR ne fait pas',
      paragraphs: ['Mieux vaut le lire ici que le découvrir pendant l’essai.'],
      list: [
        'Il ne calcule pas les salaires : il prépare les éléments de paie.',
        'Il ne suit pas les déplacements des employés pendant la journée.',
        'Il n’ouvre pas de porte et ne commande pas de tourniquet.',
        'Il n’utilise ni empreinte ni reconnaissance du visage.',
      ],
    },
  ],
  cta: {
    title: 'Le plus simple est d’essayer',
    text: 'L’essai ouvre les fonctions de l’offre Business pendant 14 jours. Ensuite, vous choisissez une offre ou vous restez sur l’offre gratuite.',
  },
};
