import { type PageContent, SHOTS } from '../page-content';

/** Intent: clock in with a QR code, and whether it can be cheated. */
export const CONTENT: PageContent = {
  page: 'qr',
  kicker: 'Un scan, une heure, une preuve',
  title: 'Le pointage par QR code, sans badgeuse',
  lead: 'Un écran à l’entrée affiche un QR code. L’employé le scanne avec son téléphone : son arrivée est enregistrée à l’heure du serveur, sur le bon site, à son nom.',
  shot: SHOTS.kiosk,
  blocks: [
    {
      kind: 'steps',
      title: 'Ce qui se passe pendant un pointage',
      steps: [
        {
          title: 'La borne affiche un nouveau code',
          text: 'Toutes les 10 secondes, un autre QR code remplace le précédent. Une photo envoyée à un collègue expire presque aussitôt.',
        },
        {
          title: 'L’employé scanne avec son téléphone',
          text: 'Il ouvre PointQR, vise le code et c’est fini. L’application s’[installe depuis le navigateur](/installer), sans magasin d’applications.',
        },
        {
          title: 'Le serveur vérifie',
          text: 'Le code est-il récent ? Le téléphone est-il celui de cet employé ? Se trouve-t-il dans la zone du site ? Un « non » suffit pour refuser.',
        },
        {
          title: 'L’heure est enregistrée',
          text: 'C’est celle du serveur. L’employé voit son heure et son statut ; le tableau de bord se met à jour en même temps.',
        },
      ],
    },
    {
      kind: 'text',
      title: 'Et si quelqu’un essaie de tricher ?',
      paragraphs: [
        'Chaque tentative est conservée avec son motif, même refusée. Le responsable voit donc les anomalies au lieu de les deviner.',
      ],
      list: [
        '**Photo du QR code** : refusée dès que le code a plus de 30 secondes.',
        '**Téléphone d’un autre** : refusé, chaque compte est lié à un appareil activé.',
        '**Pointage depuis la maison** : refusé, la position est hors de la zone du site.',
        '**Horloge du téléphone modifiée** : sans effet, elle n’est jamais lue.',
      ],
      shot: SHOTS.phone,
    },
    {
      kind: 'table',
      title: 'Quatre façons de pointer',
      lead: 'Vous pouvez les combiner sur un même site. Le niveau de contrôle n’est pas le même, autant le savoir avant de choisir.',
      head: ['Mode', 'Pour qui', 'Comment', 'Contrôle'],
      rows: [
        [
          'Téléphone et borne',
          'Employés équipés d’un smartphone',
          'L’employé scanne le QR de la borne',
          'Élevé',
        ],
        [
          'QR personnel',
          'Téléphone sans connexion',
          'L’application affiche un QR, la borne le lit',
          'Élevé',
        ],
        [
          'Badge imprimé',
          'Employés sans smartphone',
          'La borne lit la carte',
          'Moyen : une carte se prête',
        ],
        [
          'QR du site imprimé',
          'Très petites équipes, sans écran',
          'L’employé scanne l’affiche, la position est vérifiée',
          'Moyen',
        ],
      ],
    },
    {
      kind: 'text',
      title: 'Quel écran utiliser comme borne ?',
      paragraphs: [
        'Un ordinateur à l’accueil, une tablette, une télévision avec navigateur ou un ancien téléphone. Vous l’associez à un site avec un code, et il affiche le QR en continu. Le nombre de bornes est illimité dans toutes les offres.',
        'Pour lire les badges et les QR personnels, l’appareil doit avoir une caméra. Pour afficher seulement le QR, un simple écran suffit.',
        'Vous voulez comprendre la technique plus en détail ? Lisez [comment fonctionne le pointage par QR code](/blog/comment-fonctionne-pointage-qr-code).',
      ],
    },
    {
      kind: 'faq',
      title: 'Questions pratiques',
      items: [
        {
          q: 'L’employé doit-il avoir du forfait Internet ?',
          a: 'Pour scanner la borne avec son téléphone, oui. Sinon, l’application affiche son QR personnel sans connexion et c’est la borne qui le lit.',
        },
        {
          q: 'Peut-on suivre un employé toute la journée ?',
          a: 'Non. La position est lue au moment du pointage seulement. PointQR ne suit pas les déplacements.',
        },
        {
          q: 'Que faire si le téléphone est perdu ?',
          a: 'L’employé demande l’activation du nouvel appareil et un administrateur l’accepte. En attendant, un badge imprimé dépanne.',
        },
        {
          q: 'Et si on oublie de pointer la sortie ?',
          a: 'La journée est marquée incomplète et l’employé est prévenu. Il envoie une demande de correction, un administrateur décide, et l’enregistrement d’origine reste visible.',
        },
      ],
    },
  ],
  cta: {
    title: 'Affichez votre premier QR code aujourd’hui',
    text: 'Créez votre espace, ouvrez la borne sur un écran et pointez vous-même. Il n’y a rien à commander.',
  },
};
