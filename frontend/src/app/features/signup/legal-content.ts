import { MEASUREMENT_ID } from '../../core/analytics/config';

/** A paragraph, a bullet list or a table: the only shapes a legal text needs. */
export type Block =
  | string
  | { readonly list: readonly string[] }
  | { readonly head: readonly string[]; readonly rows: readonly (readonly string[])[] };

export interface Section {
  readonly title: string;
  readonly blocks: readonly Block[];
}

export const TERMS: readonly Section[] = [
  {
    title: 'Objet',
    blocks: [
      "Les présentes conditions régissent l'utilisation du service PointQR, service en ligne de " +
        'pointage par QR code dynamique, par une organisation cliente (« le Client ») et par ' +
        'les personnes qu’elle autorise (administrateurs et agents).',
    ],
  },
  {
    title: 'Compte et accès',
    blocks: [
      "L'inscription crée un espace propre au Client et un administrateur principal. Le Client " +
        "garantit l'exactitude des informations fournies et la confidentialité des identifiants. " +
        'La double authentification est obligatoire pour les administrateurs.',
      "Un agent ne rejoint l'espace que sur invitation du Client ; le code entreprise seul ne " +
        'donne aucun droit.',
    ],
  },
  {
    title: 'Offres, essai et abonnement',
    blocks: [
      "L'offre Gratuite est permanente dans ses limites. L'inscription ouvre un essai de 14 " +
        'jours des fonctions avancées, sans carte bancaire, au terme duquel l’espace revient à ' +
        "l'offre Gratuite si aucune offre n'est souscrite.",
      "À l'échéance d'une offre payante non renouvelée, le service reste utilisable 15 jours, " +
        'puis passe en lecture seule. Aucune donnée n’est supprimée automatiquement. Les prix ' +
        'sont exprimés hors taxes.',
    ],
  },
  {
    title: 'Utilisation loyale',
    blocks: [
      "Le Client s'interdit tout contournement des contrôles de pointage, tout usage frauduleux " +
        'et toute tentative d’accès aux données d’une autre organisation.',
    ],
  },
  {
    title: 'Disponibilité et responsabilité',
    blocks: [
      'PointQR met en œuvre les moyens raisonnables pour assurer la disponibilité du service. ' +
        'Les bornes continuent de fonctionner hors ligne et transmettent les pointages au retour ' +
        'de la connexion.',
    ],
  },
  {
    title: 'Données et réversibilité',
    blocks: [
      'Les données de pointage appartiennent au Client. PointQR les traite pour son compte, dans ' +
        'les conditions du contrat de traitement des données. Le Client peut exporter ses ' +
        'données à tout moment, y compris en cas de départ.',
    ],
  },
  {
    title: 'Droit applicable',
    blocks: ['Les présentes conditions sont régies par le droit ivoirien.'],
  },
];

export const DPA: readonly Section[] = [
  {
    title: 'Rôles',
    blocks: [
      'Le Client est responsable du traitement des données de ses agents. PointQR agit comme ' +
        'sous-traitant et ne traite ces données que sur instruction du Client, pour fournir le ' +
        'service de pointage.',
    ],
  },
  {
    title: 'Données traitées',
    blocks: [
      'Identité et matricule des agents, rattachement (site, service, horaire), horodatages de ' +
        "pointage fixés par le serveur, position au moment du pointage, identifiant de l'appareil " +
        'lié. Aucune donnée biométrique n’est collectée.',
    ],
  },
  {
    title: 'Finalités et durées',
    blocks: [
      'Contrôle de la présence et calcul des temps de travail. Les pointages sont conservés selon ' +
        'la durée fixée par le Client dans ses paramètres ; les positions GPS brutes sont ' +
        'minimisées puis supprimées après la durée fixée.',
    ],
  },
  {
    title: 'Sécurité',
    blocks: [
      'Isolation des organisations au niveau de la base de données, chiffrement des échanges et ' +
        'des clés des bornes, mots de passe hachés, double authentification des administrateurs, ' +
        'journal d’audit en ajout seul.',
    ],
  },
  {
    title: 'Droits des personnes',
    blocks: [
      'Chaque agent peut consulter et exporter son historique et contester un pointage. PointQR ' +
        'aide le Client à répondre aux demandes d’exercice des droits prévues par la loi ivoirienne ' +
        'n° 2013-450 relative à la protection des données à caractère personnel.',
    ],
  },
  {
    title: 'Sous-traitants ultérieurs et transferts',
    blocks: [
      'La liste des sous-traitants ultérieurs (hébergement, envoi d’e-mails, paiement) et le lieu ' +
        'd’hébergement sont publiés dans la politique de confidentialité.',
    ],
  },
  {
    title: 'Violation de données',
    blocks: [
      'PointQR informe le Client dans les meilleurs délais de toute violation de données le ' +
        'concernant, avec les informations utiles à ses propres obligations.',
    ],
  },
  {
    title: 'Fin du contrat',
    blocks: [
      'Au départ du Client, ses données restent exportables pendant la durée de conservation ' +
        'prévue au contrat, puis sont supprimées.',
    ],
  },
];

export const PRIVACY_VERSION = '2026-12-22';

/** The policy in four facts, shown above the full text. */
export const PRIVACY_SUMMARY: readonly { readonly title: string; readonly text: string }[] = [
  {
    title: 'Aucune biométrie',
    text: 'Ni empreinte digitale, ni reconnaissance faciale. Un QR code et un téléphone suffisent.',
  },
  {
    title: 'Pas de suivi GPS',
    text: "La position est lue au moment du pointage, jamais en continu ni en dehors de l'application.",
  },
  {
    title: 'Aucune revente',
    text: 'Vos données ne sont ni vendues, ni louées, ni utilisées à des fins publicitaires.',
  },
  {
    title: 'Vos droits respectés',
    text: 'Accès, rectification, opposition, effacement : une demande suffit pour les exercer.',
  },
];

/** Public privacy policy: every statement matches what the application really does. */
export const PRIVACY: readonly Section[] = [
  {
    title: 'Notre engagement',
    blocks: [
      'PointQR est un service en ligne de gestion des présences par QR code, édité à Abidjan, en ' +
        "Côte d'Ivoire. La confiance des organisations et de leurs équipes est au cœur de notre " +
        'métier : nous collectons uniquement les données nécessaires au service, et nous ' +
        'expliquons ici lesquelles, pourquoi et pour combien de temps.',
      'Cette politique s’applique aux visiteurs du site, aux personnes qui nous contactent, aux ' +
        'administrateurs des organisations clientes et aux agents qui pointent. Elle se réfère à ' +
        'la loi ivoirienne n° 2013-450 du 19 juin 2013 relative à la protection des données à ' +
        'caractère personnel.',
    ],
  },
  {
    title: 'Qui est responsable de vos données',
    blocks: [
      'La réponse dépend de la relation que vous avez avec PointQR :',
      {
        head: ['Vous êtes', 'Responsable du traitement', 'Rôle de PointQR'],
        rows: [
          [
            'Agent ou employé',
            'Votre employeur ou votre établissement',
            'Sous-traitant : nous agissons sur ses instructions',
          ],
          [
            'Administrateur, client, visiteur ou contact',
            'PointQR',
            'Responsable du compte, de l’abonnement et de l’assistance',
          ],
        ],
      },
      'Le contrat de traitement des données précise les obligations de PointQR envers les ' +
        'organisations clientes.',
    ],
  },
  {
    title: 'Les données que nous collectons',
    blocks: [
      {
        head: ['Catégorie', 'Données concernées'],
        rows: [
          [
            'Identité des agents',
            'Nom, prénoms, matricule, site, service et horaire ; téléphone, e-mail et photo de ' +
              'profil lorsqu’ils sont renseignés',
          ],
          [
            'Pointages',
            'Date et heure fixées par le serveur, sens (entrée ou sortie), position au moment du ' +
              'pointage, identifiant de l’appareil activé',
          ],
          [
            'Demandes',
            'Motif choisi dans une liste, précisions facultatives et pièce jointe éventuelle',
          ],
          [
            'Comptes et contacts',
            'Nom, e-mail, téléphone, organisation, messages envoyés à notre équipe, acceptation ' +
              'des conditions',
          ],
          ['Sécurité', 'Adresse IP, type de navigateur, journal des actions sensibles'],
          [
            'Paiements',
            'Référence, montant et statut de la transaction. PointQR ne conserve aucune donnée ' +
              'de carte bancaire',
          ],
        ],
      },
      'PointQR ne collecte aucune donnée biométrique. Pour une absence, « Raison de santé » ' +
        'suffit : aucun diagnostic n’est demandé.',
    ],
  },
  {
    title: 'Pourquoi nous les utilisons',
    blocks: [
      {
        list: [
          'Enregistrer les présences, calculer les temps de travail et produire les rapports.',
          'Traiter les demandes d’absence et de correction.',
          'Protéger les comptes et prévenir la fraude au pointage.',
          'Gérer les abonnements, les paiements et les factures.',
          'Répondre aux demandes de contact et d’assistance.',
          'Respecter nos obligations légales.',
        ],
      },
      'Vos données ne sont jamais vendues, louées ou utilisées à des fins publicitaires.',
    ],
  },
  {
    title: 'La géolocalisation',
    blocks: [
      'La position sert à vérifier que le pointage a lieu sur le site de travail. Elle est lue ' +
        'uniquement au moment du pointage, après l’autorisation donnée dans le navigateur. ' +
        'PointQR ne suit pas les déplacements et ne lit pas la position lorsque l’application ' +
        'est fermée.',
    ],
  },
  {
    title: 'Qui peut y accéder',
    blocks: [
      'Les données sont accessibles aux personnes habilitées de votre organisation et aux membres ' +
        'autorisés de l’équipe PointQR. Nous faisons aussi appel à des prestataires, chacun ' +
        'pour une tâche précise :',
      {
        head: ['Prestataire', 'Rôle'],
        rows: [
          ['Contabo', 'Hébergement des serveurs, en France'],
          ['Resend et Brevo', 'Envoi des e-mails : invitations, alertes et rapports'],
          ['Jèko', 'Paiement par Mobile Money : numéro et montant de la transaction'],
          [
            'Google, Apple, Mozilla ou Microsoft',
            'Acheminement des notifications, chiffrées, si vous les activez',
          ],
          ['OpenStreetMap', 'Affichage des cartes dans l’espace d’administration'],
          ...(MEASUREMENT_ID
            ? [['Google Analytics', 'Audience des pages publiques, si vous l’acceptez']]
            : []),
        ],
      },
    ],
  },
  {
    title: 'Où sont hébergées les données',
    blocks: [
      'Les serveurs de PointQR sont situés en France. Des copies de sauvegarde sont conservées ' +
        'séparément par notre équipe, afin de pouvoir rétablir le service en cas d’incident. ' +
        'Certains prestataires peuvent traiter des données dans d’autres pays, dans la limite de ' +
        'la tâche qui leur est confiée.',
    ],
  },
  {
    title: 'Combien de temps nous les conservons',
    blocks: [
      {
        head: ['Données', 'Durée de conservation'],
        rows: [
          [
            'Pointages',
            '5 ans par défaut, durée réglable par l’organisation. Un pointage lié à une demande ' +
              'est conservé avec elle',
          ],
          ['Positions GPS', '12 mois par défaut, durée réglable par l’organisation'],
          ['Comptes et profils', 'Tant que l’organisation utilise le service'],
          ['Sauvegardes', '60 jours au maximum'],
          ['Factures et pièces comptables', 'Durée prévue par la loi'],
        ],
      },
      'Lorsqu’une organisation quitte PointQR, elle peut exporter ses données avant leur ' +
        'suppression, dans les conditions prévues au contrat.',
    ],
  },
  {
    title: 'Comment nous les protégeons',
    blocks: [
      {
        list: [
          'Échanges chiffrés entre votre appareil et nos serveurs (HTTPS).',
          'Données de chaque organisation isolées au niveau de la base de données.',
          'Mots de passe hachés : personne ne peut les lire, pas même notre équipe.',
          'Double authentification pour les administrateurs.',
          'Journal des actions sensibles, qui ne peut pas être modifié depuis l’application.',
          'Sauvegardes quotidiennes.',
        ],
      },
      'Si une violation de données concerne une organisation cliente, nous l’en informons dans les ' +
        'meilleurs délais.',
    ],
  },
  {
    title: 'Cookies et stockage local',
    blocks: [
      ...(MEASUREMENT_ID
        ? [
            'PointQR n’utilise aucun cookie publicitaire. Un cookie indispensable maintient votre ' +
              'session ouverte.',
            'Si vous l’acceptez, Google Analytics mesure l’audience des pages publiques du site : ' +
              'pages vues, provenance et clics sur les boutons d’inscription et de contact. Il ' +
              'dépose des cookies « _ga » et n’est jamais actif dans l’espace de travail ni sur ' +
              'les bornes. Votre choix est redemandé après six mois et se modifie à tout moment ' +
              'avec « Mesure d’audience », en bas de page.',
          ]
        : [
            'PointQR n’utilise ni cookie publicitaire, ni outil de mesure d’audience tiers. Un ' +
              'seul cookie, indispensable, maintient votre session ouverte.',
          ]),
      'Votre navigateur conserve aussi quelques informations utiles au fonctionnement : thème ' +
        'd’affichage, code entreprise, identifiant de l’appareil et pointages en attente ' +
        'd’envoi sur les bornes.',
    ],
  },
  {
    title: 'Vos droits',
    blocks: [
      'Vous pouvez demander à :',
      {
        list: [
          'accéder à vos données et en obtenir une copie ;',
          'faire corriger une information inexacte ou incomplète ;',
          'vous opposer à un traitement pour un motif légitime ;',
          'faire effacer des données qui ne sont plus nécessaires.',
        ],
      },
      'Si vous êtes agent, adressez-vous d’abord à votre employeur : PointQR l’aide à vous ' +
        'répondre. Dans les autres cas, écrivez-nous depuis la page Contact. Nous pouvons vous ' +
        'demander de confirmer votre identité avant de donner suite.',
      'Vous pouvez également saisir l’Autorité de protection des données à caractère personnel ' +
        'de Côte d’Ivoire, l’ARTCI.',
    ],
  },
  {
    title: 'Évolution de cette politique',
    blocks: [
      'Nous mettons cette page à jour lorsque le service ou la réglementation évolue. La date de ' +
        'la dernière mise à jour figure en haut de page.',
    ],
  },
];
