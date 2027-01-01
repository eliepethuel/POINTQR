import { type PageContent, SHOTS } from '../page-content';

/** Intent: a company looks for its own situation (shops, offices, building sites, guards). */
export const CONTENT: PageContent = {
  page: 'companies',
  kicker: 'PME et grandes entreprises',
  title: 'Suivez vos équipes, même quand vous n’êtes pas sur place',
  lead: 'Un commerce avec deux boutiques, un bureau de trente personnes ou un groupe avec vingt agences : la même méthode de pointage partout, et un seul endroit pour la lire.',
  shot: SHOTS.dashboard,
  blocks: [
    {
      kind: 'cards',
      title: 'À chaque activité sa difficulté',
      cards: [
        {
          title: 'Bureaux et sièges',
          text: 'Un écran à l’accueil suffit. Les arrivées décalées et les départs anticipés apparaissent sans que personne ne surveille la porte.',
        },
        {
          title: 'Commerces et restaurants',
          text: 'Les équipes du matin et du soir ont chacune leur horaire. Le gérant voit l’ouverture de chaque boutique depuis son téléphone.',
        },
        {
          title: 'Dépôts et usines',
          text: 'Beaucoup d’arrivées en quelques minutes : ouvrez plusieurs bornes, elles sont illimitées. Les postes de nuit sont rattachés au bon jour.',
        },
        {
          title: 'Chantiers et sites temporaires',
          text: 'Un téléphone fait office de borne. Créez le site, réglez la zone, désactivez-le quand le chantier est fini.',
        },
        {
          title: 'Gardiennage et nettoyage',
          text: 'Les agents pointent sur le lieu de mission. L’export donne l’heure et le site de chaque passage. PointQR ne gère pas les rondes.',
        },
        {
          title: 'Cliniques et pharmacies',
          text: 'Gardes, nuits et rotations suivent leurs propres horaires, sans calcul à la main.',
        },
      ],
    },
    {
      kind: 'text',
      title: 'Qui gagne du temps dans l’entreprise ?',
      paragraphs: [],
      list: [
        '**Le dirigeant** sait combien de personnes sont présentes, sans appeler chaque site.',
        '**Le responsable RH** traite les justificatifs au fil de l’eau et prépare la paie à partir d’un fichier.',
        '**Le chef d’équipe** n’a plus de cahier à tenir ni d’heure à contester.',
        '**L’employé** consulte son propre historique et sait sur quoi repose son décompte.',
      ],
      shot: SHOTS.checkins,
    },
    {
      kind: 'steps',
      title: 'Comment démarrer sans tout bouleverser',
      lead: 'Le plus sûr est de commencer petit. Cette méthode tient en deux semaines, soit la durée de l’essai.',
      steps: [
        {
          title: 'Un site, une équipe',
          text: 'Prenez l’équipe dont les horaires sont les plus simples. Importez-la depuis Excel.',
        },
        {
          title: 'Expliquez avant d’afficher',
          text: 'Dites ce qui est enregistré, et ce qui ne l’est pas : ni empreinte, ni suivi de la position pendant la journée.',
        },
        {
          title: 'Gardez la feuille quelques jours',
          text: 'Comparez les deux. Les écarts montrent vite les réglages à revoir, comme la tolérance ou la zone.',
        },
        {
          title: 'Étendez',
          text: 'Ajoutez les autres sites un par un, avec les mêmes règles.',
        },
      ],
    },
    {
      kind: 'text',
      title: 'Vos données restent les vôtres',
      paragraphs: [
        'Chaque entreprise a son espace, isolé de ceux des autres clients. Vous choisissez qui administre, vous exportez quand vous voulez, et le [contrat de traitement des données](/traitement-des-donnees) fixe nos obligations.',
        'Vous comparez encore plusieurs outils ? Notre article [quel logiciel choisir pour gérer les présences](/blog/choisir-logiciel-gestion-presences) propose une grille de questions à poser à chaque fournisseur, nous compris.',
      ],
    },
  ],
  cta: {
    title: 'Parlons de votre organisation',
    text: 'Combien de sites, quels horaires, quelle préparation de la paie ? Une démonstration part de votre cas.',
  },
};
