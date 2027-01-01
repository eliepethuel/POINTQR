import { type PageContent, SHOTS } from '../page-content';

/** Intent: follow attendance, lateness and absences, and prepare the month (HR). */
export const CONTENT: PageContent = {
  page: 'attendance',
  kicker: 'Pour les RH et les responsables d’équipe',
  title: 'Présences, retards et absences au même endroit',
  lead: 'Le matin, vous voyez qui manque. Dans la journée, vous traitez les justificatifs. À la fin du mois, vous exportez des chiffres que chacun a pu vérifier.',
  shot: SHOTS.checkins,
  blocks: [
    {
      kind: 'text',
      title: 'Le retard, calculé de la même façon pour tous',
      paragraphs: [
        'Vous fixez l’heure prévue et une tolérance. Tant que l’employé arrive dans la tolérance, il est à l’heure. Au-delà, le retard se compte depuis l’heure prévue.',
        '**Exemple** : arrivée prévue à 7 h 30, tolérance de 10 minutes. À 7 h 38, l’employé est à l’heure. À 7 h 52, il a 22 minutes de retard.',
        'La règle est appliquée par le logiciel, pas par la personne qui tient le registre. Pour choisir vos propres seuils, lisez notre guide sur le [contrôle des retards et des absences](/blog/controler-retards-absences-employes).',
      ],
      shot: SHOTS.schedules,
    },
    {
      kind: 'table',
      title: 'Ce que dit chaque journée',
      head: ['Statut', 'Ce qu’il signifie', 'Ce que vous pouvez faire'],
      rows: [
        ['Présent', 'Arrivée dans la tolérance', 'Rien'],
        ['En retard', 'Arrivée après la tolérance', 'Attendre ou demander un justificatif'],
        ['Absent', 'Aucun pointage un jour travaillé', 'Valider une demande d’absence'],
        ['Incomplète', 'Il manque une entrée ou une sortie', 'Valider une correction'],
        ['Jour férié ou non travaillé', 'Aucun pointage attendu', 'Rien'],
      ],
    },
    {
      kind: 'text',
      title: 'Les justificatifs ne se perdent plus dans les messages',
      paragraphs: [
        'L’employé envoie sa demande depuis son téléphone : retard, absence, départ anticipé, oubli de pointage, pointage erroné ou heures supplémentaires. Il ajoute un document s’il en a un.',
        'Un administrateur valide ou refuse, avec un commentaire. Une demande validée met la journée à jour. Le pointage d’origine n’est jamais effacé : la correction s’ajoute, et le journal garde le nom de celui qui a décidé.',
      ],
      shot: SHOTS.requests,
    },
    {
      kind: 'cards',
      title: 'La fin du mois, sans ressaisie',
      lead: 'Les rapports se génèrent à la demande. Selon votre offre, ils partent aussi par e-mail, chaque jour, chaque semaine ou chaque mois.',
      cards: [
        {
          title: 'Éléments variables de paie',
          text: 'Excel : heures travaillées, heures supplémentaires, absences et minutes de retard par employé.',
        },
        {
          title: 'Feuille mensuelle',
          text: 'PDF : une fiche par employé, prête à signer.',
        },
        {
          title: 'Ponctualité',
          text: 'Excel : retards et absences par employé et par service.',
        },
        {
          title: 'Clôture du mois',
          text: 'Une fois la paie préparée, le mois est figé. Le rouvrir demande un motif, inscrit au journal.',
        },
      ],
    },
    {
      kind: 'text',
      title: 'Un fichier que votre comptable peut ouvrir',
      paragraphs: [
        'Une ligne par employé, une colonne par information. Le fichier s’ouvre dans Excel et se reprend dans votre logiciel de paie ou votre tableau habituel.',
        'PointQR ne calcule pas les salaires et n’applique pas les taux de majoration à votre place : il fournit les heures, vous gardez la règle.',
      ],
      shot: SHOTS.payroll,
    },
  ],
  cta: {
    title: 'Voyez votre équipe demain matin',
    text: 'Importez vos employés depuis Excel, envoyez les invitations et ouvrez le tableau de bord à la première arrivée.',
  },
};
