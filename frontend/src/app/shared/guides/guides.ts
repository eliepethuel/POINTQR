/**
 * Content of the guides centre (signed-in users): short, step-by-step answers, in French.
 * A guide may carry a short video with voice-over and subtitles (PQR-019): set ``video`` once
 * the file is in public/videos.
 */

export type GuideTopic = 'start' | 'agent' | 'admin' | 'kiosk';

export interface Guide {
  readonly id: string;
  readonly topic: GuideTopic;
  readonly title: string;
  readonly summary: string;
  readonly steps: readonly string[];
  readonly tips?: readonly string[];
  /** Short video with voice-over under /videos (loaded only when the guide is opened). */
  readonly video?: string;
  /** Still shown before the video plays. */
  readonly poster?: string;
  /** Screen of the application the guide is about. */
  readonly link?: { readonly label: string; readonly path: string };
  /** Extra words for the search (synonyms people type). */
  readonly keywords?: string;
}

export const TOPICS: readonly { readonly id: GuideTopic; readonly label: string }[] = [
  { id: 'start', label: 'Pour commencer' },
  { id: 'agent', label: 'Agents' },
  { id: 'admin', label: 'Responsables' },
  { id: 'kiosk', label: 'Bornes' },
];

/** What each audience sees: an agent only needs the first two topics. */
export const TOPICS_FOR = {
  agent: ['start', 'agent'],
  admin: ['start', 'agent', 'admin', 'kiosk'],
} as const satisfies Record<string, readonly GuideTopic[]>;

export const GUIDES: readonly Guide[] = [
  // --- Pour commencer ----------------------------------------------------------------------
  {
    id: 'installer-iphone',
    video: '/videos/installer-iphone.mp4',
    poster: '/videos/installer-iphone.jpg',
    topic: 'start',
    title: "Installer l'application sur iPhone",
    summary:
      "PointQR s'ajoute à l'écran d'accueil comme une application, sans passer par l'App Store.",
    steps: [
      'Ouvrez pointqr.tech avec Safari (pas avec un autre navigateur).',
      'Appuyez sur le bouton Partager (le carré avec une flèche vers le haut).',
      "Faites défiler et choisissez « Sur l'écran d'accueil ».",
      "Appuyez sur « Ajouter » : l'icône PointQR apparaît sur votre écran d'accueil.",
    ],
    tips: ["Ouvrez ensuite PointQR depuis cette icône : l'application s'affiche en plein écran."],
    link: { label: 'Page d’installation', path: '/installer' },
    keywords: 'ios apple safari écran d accueil télécharger',
  },
  {
    id: 'installer-android',
    video: '/videos/installer-android.mp4',
    poster: '/videos/installer-android.jpg',
    topic: 'start',
    title: "Installer l'application sur Android",
    summary: 'Installez PointQR en deux appuis depuis Chrome.',
    steps: [
      'Ouvrez pointqr.tech avec Chrome.',
      "Appuyez sur « Installer » dans la bannière, ou sur le menu ⋮ puis « Installer l'application ».",
      "Confirmez : l'icône PointQR apparaît avec vos autres applications.",
    ],
    link: { label: 'Page d’installation', path: '/installer' },
    keywords: 'samsung tecno itel chrome télécharger play store',
  },
  {
    id: 'connexion',
    topic: 'start',
    title: 'Se connecter',
    summary:
      'Trois informations suffisent : le code entreprise, votre identifiant et votre mot de passe.',
    steps: [
      'Ouvrez la page de connexion de PointQR.',
      'Saisissez le code entreprise (donné par votre employeur, par exemple FAMILLEN).',
      'Saisissez votre identifiant (votre e-mail si vous avez rejoint avec un lien) et votre mot de passe.',
      'Les responsables saisissent ensuite le code à 6 chiffres de leur application d’authentification.',
    ],
    tips: [
      'Une fois connecté, vous le restez : le code n’est redemandé qu’après une déconnexion.',
      'Après 5 essais ratés, le compte est bloqué 15 minutes.',
    ],
    keywords: 'login identifiant code entreprise mot de passe',
  },
  {
    id: 'mot-de-passe-oublie',
    topic: 'start',
    title: 'Mot de passe oublié',
    summary: 'Un lien pour choisir un nouveau mot de passe, par e-mail ou par votre responsable.',
    steps: [
      'Sur la page de connexion, appuyez sur « Mot de passe oublié ? ».',
      'Saisissez le code entreprise et votre identifiant ou votre e-mail : un lien valable une heure arrive par e-mail.',
      "Pas d'e-mail sur votre compte ? Demandez à votre responsable : il ouvre Utilisateurs, votre compte, puis « Réinitialiser le mot de passe », et vous fait scanner le QR affiché.",
    ],
    tips: ['Un nouveau mot de passe ferme toutes vos sessions ouvertes.'],
    keywords: 'oublié réinitialiser perdu',
  },

  // --- Agents ----------------------------------------------------------------------------------
  {
    id: 'rejoindre',
    video: '/videos/rejoindre.mp4',
    poster: '/videos/rejoindre.jpg',
    topic: 'agent',
    title: 'Rejoindre son entreprise avec un lien',
    summary: 'Votre employeur vous envoie un lien : vous créez votre accès vous-même.',
    steps: [
      'Ouvrez le lien reçu (WhatsApp, SMS, e-mail) ou scannez le QR montré par votre responsable.',
      'Le code de l’entreprise est déjà rempli : saisissez nom, prénoms, e-mail et un mot de passe.',
      'Appuyez sur « Rejoindre » : votre accès est créé « en attente ».',
      'Dès que votre responsable vous valide, vous pouvez pointer.',
    ],
    tips: ['Votre identifiant de connexion est l’e-mail que vous avez saisi.'],
    keywords: 'invitation adhésion inscription lien',
  },
  {
    id: 'activer-telephone',
    topic: 'agent',
    title: 'Activer son téléphone',
    summary: 'Un seul téléphone peut pointer pour vous : il s’active à la première connexion.',
    steps: [
      'Connectez-vous sur votre téléphone.',
      'Appuyez sur « Activer ce téléphone ».',
      'Autorisez la caméra et la localisation quand le téléphone le demande.',
    ],
    tips: [
      'Si vous effacez les données du navigateur, il faudra activer le téléphone à nouveau.',
      'Pour changer de téléphone, voyez le guide « Changer de téléphone ».',
    ],
    keywords: 'lier appareil première fois',
  },
  {
    id: 'pointer',
    video: '/videos/premier-pointage.mp4',
    poster: '/videos/premier-pointage.jpg',
    topic: 'agent',
    title: 'Pointer chaque jour',
    summary: 'Arrivée et départ : vous scannez le QR de la borne avec votre téléphone.',
    steps: [
      'Ouvrez PointQR et restez sur l’onglet « Pointer » : il indique si le prochain pointage est une entrée ou une sortie.',
      'Visez le QR affiché sur la borne de l’entrée avec la caméra.',
      'Le résultat s’affiche aussitôt : « Entrée enregistrée » ou « Sortie enregistrée », avec l’heure.',
    ],
    tips: [
      'C’est l’heure du serveur qui compte, jamais celle de votre téléphone.',
      'Votre position n’est lue qu’au moment du pointage, jamais en continu.',
      'Un second scan dans les 2 minutes est ignoré : le premier compte.',
    ],
    keywords: 'scanner qr arrivée départ entrée sortie',
  },
  {
    id: 'pointage-refuse',
    topic: 'agent',
    title: 'Mon pointage est refusé',
    summary: 'Le message indique la cause. Voici que faire dans les cas les plus courants.',
    steps: [
      '« Hors zone » : vous êtes trop loin du site. Pointez sur place ; si le GPS est imprécis dans le bâtiment, prévenez votre responsable (il peut élargir la zone).',
      '« Position absente » : autorisez la localisation pour le navigateur ou l’application, puis réessayez.',
      '« QR expiré » : ne scannez pas une photo ni une capture, scannez la borne directement.',
      '« Appareil non autorisé » : ce n’est pas votre téléphone activé. Demandez le changement (guide « Changer de téléphone »).',
      '« Adhésion en attente » : votre responsable doit encore valider votre arrivée.',
      '« Position simulée » : désinstallez l’application de fausse position.',
    ],
    tips: ['Chaque refus est enregistré : en cas d’erreur, faites une demande de correction.'],
    keywords: 'erreur refusé hors zone gps position qr expiré',
  },
  {
    id: 'mon-qr',
    topic: 'agent',
    title: 'Pointer sans connexion : « Mon QR »',
    summary: 'Pas de réseau ? Présentez votre QR personnel à la borne.',
    steps: [
      'Ouvrez l’onglet « Mon QR » : un QR qui change toutes les 10 secondes s’affiche.',
      'Présentez l’écran à la caméra de la borne.',
      'La borne enregistre le pointage, même si votre téléphone n’a pas internet.',
    ],
    keywords: 'hors ligne sans internet réseau badge',
  },
  {
    id: 'demande',
    topic: 'agent',
    title: 'Justifier un retard ou un oubli',
    summary: 'Une demande à votre responsable : retard, absence, oubli de pointage, heures sup.',
    steps: [
      'Appuyez sur « Demandes » en haut de l’écran, puis « Nouvelle demande ».',
      'Choisissez l’objet (retard, absence, départ anticipé, oubli de pointage, pointage erroné, heures supplémentaires) et la date.',
      'Pour un oubli, indiquez le sens (entrée ou sortie) et l’heure réelle.',
      'Écrivez le motif, joignez un justificatif si besoin, puis « Envoyer ».',
    ],
    tips: ['Tant qu’elle n’est pas traitée, vous pouvez « Annuler ma demande ».'],
    link: { label: 'Demandes', path: '/app/demandes' },
    keywords: 'justificatif absence retard oubli correction',
  },
  {
    id: 'changer-telephone',
    topic: 'agent',
    title: 'Changer de téléphone',
    summary: 'Le nouveau téléphone doit être validé par votre responsable.',
    steps: [
      'Connectez-vous sur le nouveau téléphone : le message « Un autre téléphone est lié à votre compte » s’affiche.',
      'Appuyez sur « Demander le changement ».',
      'En attendant, pointez avec l’ancien téléphone ou votre badge.',
      'Une fois validé, appuyez sur « Vérifier » : le nouveau téléphone peut pointer, l’ancien non.',
    ],
    keywords: 'nouveau téléphone perdu cassé changement',
  },
  {
    id: 'historique',
    topic: 'agent',
    title: 'Voir mes journées',
    summary: 'Vos pointages, retards et absences, jour par jour.',
    steps: [
      'Ouvrez l’onglet « Historique » de l’application.',
      'Chaque jour montre son statut (présent, retard, absent…) et vos pointages.',
      'Une erreur ? Faites une demande de correction.',
    ],
    keywords: 'historique retards absences mois',
  },

  // --- Responsables ----------------------------------------------------------------------------
  {
    id: 'demarrer',
    topic: 'admin',
    title: 'Démarrer son espace',
    summary: 'Cinq étapes pour pointer dès aujourd’hui : site, horaire, services, agents, borne.',
    steps: [
      'À la première connexion, l’assistant « Mise en place » s’ouvre.',
      'Créez votre premier site (le lieu où les agents pointent) et placez-le sur la carte.',
      'Définissez l’horaire (heures d’arrivée et de départ, tolérance de retard).',
      'Ajoutez vos services, puis vos agents, puis installez une borne.',
    ],
    tips: ['Vous pouvez « Passer l’assistant » et tout faire plus tard depuis le menu.'],
    link: { label: 'Mise en place', path: '/app/demarrage' },
    keywords: 'assistant début configuration installation',
  },
  {
    id: 'double-authentification',
    topic: 'admin',
    title: 'Le code à 6 chiffres (double authentification)',
    summary: 'Il protège les comptes responsables. Il est demandé à la connexion, pas en continu.',
    steps: [
      'Installez Google Authenticator, Microsoft Authenticator ou FreeOTP sur votre téléphone.',
      'À la connexion, scannez le QR affiché avec cette application, puis saisissez le code à 6 chiffres.',
      'Ensuite, chaque connexion demande le code du moment.',
    ],
    tips: [
      'Un nouveau responsable peut choisir « Plus tard » pendant 7 jours après son inscription.',
      'Téléphone perdu ? L’administrateur principal réinitialise le code d’un autre responsable dans Utilisateurs.',
    ],
    keywords: 'mfa 2fa authentificateur google code',
  },
  {
    id: 'site',
    topic: 'admin',
    title: 'Créer un site et sa zone',
    summary:
      'Le site est le lieu de pointage, avec un rayon autour duquel le pointage est accepté.',
    steps: [
      'Ouvrez Sites, puis « Nouveau site ».',
      'Saisissez le nom et l’adresse, puis cliquez sur la carte pour placer le site.',
      'Réglez le rayon (150 m par défaut). Élargissez-le si le GPS est imprécis dans le bâtiment.',
    ],
    link: { label: 'Sites', path: '/app/sites' },
    keywords: 'lieu adresse carte rayon zone gps géorepérage',
  },
  {
    id: 'horaires',
    topic: 'admin',
    title: 'Définir les horaires et jours fériés',
    summary: 'L’horaire sert à calculer retards, absences et heures travaillées.',
    steps: [
      'Ouvrez Horaires, puis « Nouvel horaire ».',
      'Indiquez les jours travaillés, l’heure d’arrivée et de départ, la tolérance de retard et la pause.',
      'Un départ avant l’arrivée (20:00 → 06:00) crée un poste de nuit.',
      'Les jours fériés de Côte d’Ivoire sont déjà chargés : ajoutez ceux propres à l’entreprise.',
    ],
    tips: [
      'Un retard se compte depuis l’heure prévue : arrivée prévue 7:30, pointage 7:52, 22 min de retard.',
    ],
    link: { label: 'Horaires', path: '/app/horaires' },
    keywords: 'horaire planning férié nuit tolérance',
  },
  {
    id: 'inviter-agents',
    video: '/videos/inviter-agents.mp4',
    poster: '/videos/inviter-agents.jpg',
    topic: 'admin',
    title: 'Inviter ses agents avec un lien',
    summary:
      'Un seul lien à partager : chaque agent crée son accès et reçoit un matricule automatique.',
    steps: [
      'Ouvrez Agents, puis « Inviter des agents ».',
      'Copiez le lien ou envoyez-le sur WhatsApp. Sur place, faites scanner le QR.',
      'Chaque agent qui s’inscrit apparaît « en attente », avec un matricule automatique (001, 002…).',
      'Validez-le dans Adhésions (voir le guide suivant).',
    ],
    tips: [
      'Pour placer les personnes directement dans un service : Organigramme, puis « Inviter » à côté du service.',
      'Le lien est valable 30 jours, pour autant d’agents que nécessaire.',
    ],
    link: { label: 'Agents', path: '/app/agents' },
    keywords: 'invitation lien whatsapp partager recruter',
  },
  {
    id: 'adhesions',
    topic: 'admin',
    title: 'Valider les nouveaux agents',
    summary: 'Un agent inscrit par le lien ne pointe qu’après votre validation.',
    steps: [
      'Ouvrez Adhésions : la liste « À valider » montre les personnes en attente.',
      'Cliquez sur « Valider », puis choisissez le site, l’horaire et le service.',
      'Laissez le matricule vide pour garder celui attribué automatiquement.',
      'Une inconnue ? Cliquez sur « Refuser ».',
    ],
    link: { label: 'Adhésions', path: '/app/adhesions' },
    keywords: 'valider adhésion en attente refuser matricule',
  },
  {
    id: 'ajouter-agents',
    topic: 'admin',
    title: 'Ajouter des agents vous-même',
    summary: 'Un par un, ou toute la liste du personnel d’un coup avec un fichier Excel.',
    steps: [
      'Un par un : Agents, puis « Nouvel agent ». Laissez le matricule vide pour un numéro automatique.',
      'En masse : Agents, puis « Importer Excel / CSV », téléchargez le modèle et remplissez-le.',
      'Déposez le fichier : les erreurs sont listées ligne par ligne, rien n’est enregistré tant qu’il en reste.',
      'Ensuite, invitez-les : ouvrez l’agent puis « Inviter l’agent » (lien personnel valable 7 jours).',
    ],
    link: { label: 'Agents', path: '/app/agents' },
    keywords: 'import excel csv fichier personnel créer',
  },
  {
    id: 'supprimer-agent',
    topic: 'admin',
    title: 'Retirer un agent',
    summary:
      'Supprimer s’il n’a jamais pointé, sinon le désactiver : son historique est gardé 5 ans.',
    steps: [
      'Ouvrez Agents et cliquez sur l’agent.',
      'L’administrateur principal clique sur « Supprimer l’agent » et confirme.',
      'S’il a déjà pointé, PointQR propose de le désactiver : il ne peut plus pointer ni se connecter.',
    ],
    tips: ['La même personne peut revenir plus tard avec le lien d’invitation.'],
    link: { label: 'Agents', path: '/app/agents' },
    keywords: 'supprimer désactiver départ licencié démission',
  },
  {
    id: 'demandes-responsable',
    topic: 'admin',
    title: 'Traiter les demandes des agents',
    summary: 'Retards justifiés, oublis de pointage, absences : vous validez ou refusez.',
    steps: [
      'Ouvrez Demandes : le filtre « À traiter » montre celles en attente.',
      'Ouvrez la pièce jointe s’il y en a une, ajoutez un commentaire si besoin.',
      'Cliquez sur « Valider » ou « Refuser ».',
    ],
    tips: [
      'Une validation met la journée à jour (« Retard justifié »…). Un oubli validé ajoute le pointage manquant sans effacer l’original.',
    ],
    link: { label: 'Demandes', path: '/app/demandes' },
    keywords: 'demande justificatif valider refuser correction',
  },
  {
    id: 'telephones',
    topic: 'admin',
    title: 'Valider un changement de téléphone',
    summary: 'Un agent qui change de téléphone attend votre accord.',
    steps: [
      'Ouvrez Téléphones : les demandes de changement s’y trouvent.',
      'Cliquez sur « Valider » : le nouveau téléphone est lié, l’ancien ne peut plus pointer.',
      'Ou « Refuser » si la demande vous paraît suspecte.',
    ],
    link: { label: 'Téléphones', path: '/app/telephones' },
    keywords: 'téléphone changement appareil valider',
  },
  {
    id: 'rapports',
    topic: 'admin',
    title: 'Sortir les rapports et clôturer le mois',
    summary: 'Ponctualité, feuilles de présence, éléments de paie : prêts en quelques secondes.',
    steps: [
      'Ouvrez Rapports, choisissez le type (Ponctualité, Feuilles de présence, Éléments de paie, Pointages bruts) et la période.',
      'Cliquez sur « Générer », puis « Télécharger » quand le fichier est prêt.',
      'Envois automatiques : cochez un, plusieurs ou tous les rapports, ils partent par e-mail au rythme choisi.',
      'Paie faite ? « Clôturer le mois » fige les journées : plus aucune correction n’est acceptée.',
    ],
    link: { label: 'Rapports', path: '/app/rapports' },
    keywords: 'rapport excel pdf paie présence export clôture',
  },
  {
    id: 'badges',
    topic: 'admin',
    title: 'Agents sans smartphone : les badges',
    summary: 'Une carte avec un QR, scannée par la borne.',
    steps: [
      'Ouvrez Rapports, choisissez « Badges QR » puis « Générer ».',
      'Imprimez la planche et plastifiez les cartes.',
      'Badge perdu ? Sur la fiche de l’agent, « Réimprimer le badge » : l’ancien est aussitôt refusé.',
    ],
    link: { label: 'Rapports', path: '/app/rapports' },
    keywords: 'badge carte imprimer sans téléphone',
  },
  {
    id: 'abonnement',
    topic: 'admin',
    title: 'Changer d’offre et payer',
    summary: 'Choisissez l’offre adaptée à votre nombre d’agents, au mois ou à l’année.',
    steps: [
      'Ouvrez Abonnement : l’offre actuelle et l’usage de chaque limite s’affichent.',
      'Sur l’offre voulue, cliquez sur « Choisir cette offre » : le formulaire de commande s’ouvre.',
      'Choisissez mensuel ou annuel (2 mois offerts), puis le moyen de paiement.',
      'Virement : l’abonnement s’active dès que l’équipe PointQR reçoit le paiement.',
    ],
    tips: ['Seul l’administrateur principal change d’offre et paie.'],
    link: { label: 'Abonnement', path: '/app/abonnement' },
    keywords: 'offre prix payer facture abonnement mobile money virement',
  },

  // --- Bornes ----------------------------------------------------------------------------------
  {
    id: 'installer-borne',
    video: '/videos/installer-borne.mp4',
    poster: '/videos/installer-borne.jpg',
    topic: 'kiosk',
    title: 'Installer une borne à l’entrée',
    summary:
      'N’importe quel écran avec un navigateur : PC, tablette, ancien téléphone, télévision.',
    steps: [
      'Dans Bornes, cliquez sur « Nouvelle borne », choisissez le site et un nom, puis « Générer le code ».',
      'Sur l’appareil de l’entrée, ouvrez pointqr.tech/kiosk.',
      'Saisissez le code entreprise, puis le code à 6 chiffres (valable 15 minutes).',
      'La borne affiche le QR de pointage, renouvelé toutes les 10 secondes.',
    ],
    tips: [
      'Plus rapide : connecté sur l’appareil lui-même, cliquez sur « Utiliser cet appareil ».',
    ],
    link: { label: 'Bornes', path: '/app/bornes' },
    keywords: 'borne tablette écran entrée kiosque appairer',
  },
  {
    id: 'borne-allumee',
    topic: 'kiosk',
    title: 'Garder la borne allumée toute la journée',
    summary: 'Quelques réglages pour une borne qui ne s’éteint pas.',
    steps: [
      'Branchez l’appareil sur secteur.',
      'Désactivez la mise en veille de l’écran (sur Windows : Paramètres, Système, Alimentation, « Jamais »).',
      'Passez en plein écran (F11 sur un ordinateur).',
      'Installez la borne comme une application pour la rouvrir d’un appui.',
    ],
    tips: [
      'Sans internet, la borne garde les pointages en mémoire et les envoie au retour du réseau.',
    ],
    keywords: 'veille écran éteint plein écran hors ligne',
  },
  {
    id: 'qr-site',
    topic: 'kiosk',
    title: 'Pas de borne : le QR du site à imprimer',
    summary: 'Pour une petite structure : une feuille avec un QR fixe, affichée au mur.',
    steps: [
      'Ouvrez Sites et cliquez sur « QR à imprimer » à côté du site.',
      'Imprimez la feuille et affichez-la à l’entrée.',
      'Feuille photographiée ou emportée ? Générez une nouvelle feuille : les anciennes sont refusées.',
    ],
    tips: ['Le contrôle repose alors sur la position et le téléphone de l’agent.'],
    link: { label: 'Sites', path: '/app/sites' },
    keywords: 'imprimer feuille mur sans borne petite',
  },
  {
    id: 'borne-retirer',
    topic: 'kiosk',
    title: 'Borne volée, déplacée ou en trop',
    summary: 'Révoquez-la ou supprimez-la : ses QR sont refusés immédiatement.',
    steps: [
      'Ouvrez Bornes.',
      '« Révoquer » : la borne reste dans la liste mais ne fonctionne plus.',
      '« Supprimer » : elle disparaît de la liste. Ses pointages passés sont conservés.',
      '« Régénérer la clé » si l’écran a pu être copié : la borne récupère sa nouvelle clé seule.',
    ],
    link: { label: 'Bornes', path: '/app/bornes' },
    keywords: 'révoquer supprimer vol perte clé',
  },
];
