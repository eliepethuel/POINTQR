import type { PageContent } from '../page-content';

/** Intent: how much. */
export const CONTENT: PageContent = {
  page: 'pricing',
  kicker: 'En francs CFA, hors taxes',
  title: 'Un prix fixe selon la taille de votre équipe',
  lead: 'Commencez gratuitement avec 5 employés. Au-delà, chaque offre couvre un nombre d’employés et de sites. Les bornes sont illimitées partout.',
  blocks: [
    {
      kind: 'pricing',
      title: 'Les offres',
      lead: 'Sans engagement de durée. En payant l’année, vous réglez 10 mois au lieu de 12.',
    },
    {
      kind: 'text',
      title: 'Ce qui fait varier le prix, et ce qui ne le change pas',
      paragraphs: [
        'Deux choses comptent : le nombre d’employés actifs et le nombre de sites. Quand vous approchez d’une limite, l’administrateur est prévenu. Vous changez alors d’offre, sans perdre vos données.',
        'Le nombre de bornes, de pointages et de demandes ne change rien. Il n’y a ni frais d’installation ni matériel obligatoire.',
      ],
    },
    {
      kind: 'steps',
      title: 'De l’essai à l’abonnement',
      steps: [
        {
          title: '14 jours d’essai',
          text: 'Les fonctions de l’offre Business, sans carte bancaire.',
        },
        {
          title: 'Votre choix',
          text: 'Vous prenez l’offre adaptée, ou l’espace passe de lui-même à l’offre gratuite : 5 employés, 1 site et 3 mois d’historique.',
        },
        {
          title: 'À l’échéance',
          text: 'Vous avez 15 jours pour renouveler, pendant lesquels tout fonctionne. Après, l’espace reste consultable et exportable, mais n’enregistre plus de pointage.',
        },
      ],
    },
    {
      kind: 'faq',
      title: 'Questions sur les tarifs',
      items: [
        {
          q: 'L’offre gratuite est-elle limitée dans le temps ?',
          a: 'Non. Elle reste gratuite jusqu’à 5 employés et 1 site. Un espace sans aucun pointage pendant 6 mois est archivé.',
        },
        {
          q: 'Y a-t-il un tarif pour les écoles ?',
          a: 'Oui. La gamme Éducation est facturée à l’année scolaire et concerne le personnel enseignant et administratif. Elle est présentée sur la page [établissements scolaires](/etablissements-scolaires).',
        },
        {
          q: 'Nous sommes plus de 500, comment faire ?',
          a: 'L’offre Sur mesure se construit avec vous. [Demandez un devis](/contact) en indiquant le nombre d’employés et de sites.',
        },
        {
          q: 'Combien coûte une badgeuse à côté ?',
          a: 'PointQR n’en demande pas. Un ordinateur, une tablette ou un ancien téléphone sert de borne.',
        },
      ],
    },
  ],
  cta: {
    title: 'Commencez sans rien payer',
    text: 'Créez votre espace, faites pointer votre équipe et décidez à la fin de l’essai.',
  },
};
