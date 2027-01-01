import { type PageContent, SHOTS } from '../page-content';

/** Intent: buy a time clock software in Côte d'Ivoire. */
export const CONTENT: PageContent = {
  page: 'software',
  kicker: 'Conçu à Abidjan',
  title: 'Le logiciel de pointage pensé pour la Côte d’Ivoire',
  lead: 'PointQR enregistre les arrivées et les départs de vos employés avec un QR code et leur téléphone. Pas de badgeuse à commander, pas d’empreinte à collecter, un prix affiché en francs CFA.',
  shot: SHOTS.dashboard,
  blocks: [
    {
      kind: 'text',
      title: 'Ce qu’un logiciel de pointage doit régler',
      paragraphs: [
        'À la fin du mois, quelqu’un reprend les feuilles d’émargement, devine les heures illisibles et discute celles qui sont contestées. Le problème vient rarement des employés : il vient d’un registre que personne ne peut vérifier.',
        'Un logiciel de pointage doit donc répondre à trois questions, chaque jour, sans ressaisie :',
      ],
      list: [
        '**Qui est là ?** Le tableau de bord affiche les présents, les retards et les absents du matin, site par site.',
        '**À quelle heure, vraiment ?** L’heure enregistrée est celle du serveur. Changer l’heure de son téléphone ne sert à rien.',
        '**Que transmettre à la paie ?** Les jours, les heures, les retards et les absences sortent dans un fichier Excel.',
      ],
    },
    {
      kind: 'table',
      title: 'Feuille, badgeuse, biométrie ou QR code ?',
      lead: 'Chaque méthode a sa place. Voici ce qui change au quotidien pour une entreprise qui a plusieurs équipes ou plusieurs sites.',
      head: ['', 'Feuille papier', 'Badgeuse à carte', 'Biométrie', 'PointQR'],
      rows: [
        [
          'Matériel à acheter',
          'Aucun',
          'Un lecteur par entrée, des cartes',
          'Un lecteur par entrée',
          'Aucun : un écran ou un téléphone déjà présent suffit',
        ],
        [
          'Heure retenue',
          'Celle que l’on écrit',
          'Celle du lecteur',
          'Celle du lecteur',
          'Celle du serveur',
        ],
        [
          'Pointer pour un collègue',
          'Facile',
          'Possible en prêtant sa carte',
          'Difficile',
          'Difficile : QR de 10 secondes, téléphone activé, position vérifiée',
        ],
        [
          'Données sensibles',
          'Non',
          'Non',
          'Oui : autorisation préalable de l’ARTCI',
          'Non : ni empreinte ni visage',
        ],
        [
          'Fin de mois',
          'Ressaisie',
          'Selon le logiciel fourni',
          'Selon le logiciel fourni',
          'Export Excel, PDF et CSV',
        ],
      ],
    },
    {
      kind: 'text',
      title: 'Sans biométrie, un choix qui compte ici',
      paragraphs: [
        'En Côte d’Ivoire, les données biométriques relèvent de la loi n° 2013-450 sur la protection des données à caractère personnel. Le 20 juin 2024, l’ARTCI a rappelé, dans un [avertissement valant mise en demeure](https://business.abidjan.net/communique/8525-avertissement-et-mise-en-demeure-relative-a-lutilisation-de-la-biometrie), que leur utilisation sans autorisation préalable est interdite, dans le public comme dans le privé.',
        'PointQR ne demande ni empreinte ni photo du visage pour pointer. La position du téléphone est lue au moment du scan, pour vérifier que l’employé est sur place, et jamais le reste du temps. Notre [politique de confidentialité](/confidentialite) détaille chaque donnée et sa durée de conservation.',
      ],
    },
    {
      kind: 'cards',
      title: 'D’Abidjan à l’intérieur du pays',
      lead: 'Un siège au Plateau, un dépôt à Yopougon, une agence à Bouaké : chaque site a sa zone et sa borne, et tout arrive dans le même espace.',
      cards: [
        {
          title: 'La connexion coupe ?',
          text: 'La borne continue d’enregistrer les badges et les QR personnels, puis les transmet au retour d’Internet, dans la limite de 7 jours.',
        },
        {
          title: 'Un employé sans smartphone ?',
          text: 'Il reçoit un badge QR imprimé et le présente à la borne. Son pointage rejoint les autres.',
        },
        {
          title: 'Un budget en francs CFA',
          text: 'Le prix dépend de la taille de l’équipe, pas du nombre de bornes. Tous les montants sont sur la page [tarifs](/tarifs).',
        },
        {
          title: 'Les jours fériés ivoiriens',
          text: 'Ils sont dans le calendrier, et vous ajoutez vos propres périodes. Un jour férié n’est pas compté comme une absence.',
        },
      ],
    },
    {
      kind: 'faq',
      title: 'Avant de choisir',
      items: [
        {
          q: 'Faut-il un informaticien pour installer PointQR ?',
          a: 'Non. PointQR s’ouvre dans un navigateur. Un assistant vous fait créer le site, l’horaire, les premiers employés et la borne.',
        },
        {
          q: 'PointQR calcule-t-il la paie ?',
          a: 'Non. Il prépare les éléments variables : heures travaillées, heures supplémentaires, retards et absences. Votre service ou votre comptable garde la main sur le calcul du salaire.',
        },
        {
          q: 'Peut-on l’utiliser dans un autre pays ?',
          a: 'Oui. L’inscription est ouverte à plusieurs pays d’Afrique francophone, dont le Sénégal, le Mali, le Burkina Faso, le Bénin, le Togo et le Cameroun. Les prix sont en francs CFA.',
        },
        {
          q: 'Que deviennent nos données si nous arrêtons ?',
          a: 'L’espace passe en consultation après 15 jours de délai. Vos données restent lisibles et exportables.',
        },
      ],
    },
  ],
  cta: {
    title: 'Essayez avec une seule équipe',
    text: 'Choisissez un site, faites pointer l’équipe pendant deux semaines, puis comparez avec vos feuilles. L’essai complet dure 14 jours.',
  },
};
