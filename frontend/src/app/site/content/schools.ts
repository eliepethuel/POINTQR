import { type PageContent, SHOTS } from '../page-content';

/** Intent: a school follows its staff (not its pupils). */
export const CONTENT: PageContent = {
  page: 'schools',
  kicker: 'Écoles, collèges, lycées, universités',
  title: 'Le pointage du personnel dans votre établissement',
  lead: 'Les enseignants n’arrivent pas tous à la même heure et ne restent pas toute la journée. PointQR enregistre leurs passages sans cahier à signer dans la salle des professeurs.',
  shot: SHOTS.schedules,
  blocks: [
    {
      kind: 'text',
      title: 'Pour le personnel, pas pour les élèves',
      paragraphs: [
        'PointQR suit les enseignants, les surveillants, l’administration et le personnel d’entretien. Il ne fait pas l’appel en classe et n’enregistre aucune donnée d’élève.',
        'Ce choix garde l’outil simple : un écran au secrétariat ou à l’entrée, un scan à l’arrivée, un scan au départ.',
      ],
    },
    {
      kind: 'cards',
      title: 'Les situations d’une école',
      cards: [
        {
          title: 'Permanents et vacataires',
          text: 'Créez un horaire pour l’administration, un autre pour chaque groupe d’enseignants, et affectez-les sur une période.',
        },
        {
          title: 'Congés scolaires',
          text: 'Déclarez les périodes sans cours dans le calendrier : elles ne comptent pas comme des absences.',
        },
        {
          title: 'Plusieurs bâtiments',
          text: 'Primaire, collège et lycée peuvent être des sites distincts, suivis par la même direction.',
        },
        {
          title: 'Absence imprévue',
          text: 'La direction voit le matin qui n’est pas arrivé et peut organiser un remplacement. L’enseignant envoie son justificatif depuis son téléphone.',
        },
      ],
    },
    {
      kind: 'text',
      title: 'Une gamme Éducation, à l’année scolaire',
      paragraphs: [
        'Les écoles paient une fois par année scolaire, à un tarif plus bas que celui des entreprises. Les montants sont sur la page [tarifs](/tarifs), onglet « Éducation ».',
        'Pour un établissement public, une offre se construit sur devis. [Écrivez-nous](/contact) avec le nombre d’agents et de sites.',
      ],
    },
    {
      kind: 'text',
      title: 'Des heures que chacun peut relire',
      paragraphs: [
        'À la fin du mois, l’établissement édite une feuille PDF par personne, prête à signer, et un fichier Excel des heures et des absences. Pour un vacataire, les heures de présence sont écrites noir sur blanc.',
        'PointQR compte le temps entre l’entrée et la sortie. Il ne connaît pas l’emploi du temps des cours : le nombre d’heures enseignées reste à rapprocher de votre planning.',
      ],
      shot: SHOTS.payroll,
    },
    {
      kind: 'faq',
      title: 'Questions des directions',
      items: [
        {
          q: 'Faut-il acheter une tablette ?',
          a: 'Non. L’ordinateur du secrétariat peut afficher le QR code. Une petite école peut même imprimer le QR du site.',
        },
        {
          q: 'Les enseignants doivent-ils donner leurs empreintes ?',
          a: 'Non. PointQR n’utilise aucune donnée biométrique.',
        },
        {
          q: 'Peut-on essayer avant la rentrée ?',
          a: 'Oui. L’essai dure 14 jours. Faites-le avec l’administration, présente avant les enseignants.',
        },
      ],
    },
  ],
  cta: {
    title: 'Préparez la prochaine période',
    text: 'Commencez avec le personnel administratif, puis invitez les enseignants quand tout est réglé.',
  },
};
