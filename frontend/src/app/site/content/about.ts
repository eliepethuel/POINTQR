import type { PageContent } from '../page-content';

/** Intent: who is behind PointQR, and can it be trusted. */
export const CONTENT: PageContent = {
  page: 'about',
  kicker: 'Abidjan, Côte d’Ivoire',
  title: 'Un pointage que personne n’a à contester',
  lead: 'PointQR est né d’une question simple : pourquoi faut-il encore croire une feuille de présence sur parole ?',
  blocks: [
    {
      kind: 'text',
      title: 'Ce que nous construisons',
      paragraphs: [
        'PointQR est un logiciel en ligne de gestion des présences, fondé et développé à Abidjan par ELIE EHOUSSOU. Il remplace la feuille d’émargement par un QR code qui change toutes les 10 secondes.',
        'Nous nous adressons aux entreprises, aux écoles, aux structures de santé et aux administrations qui veulent connaître les présences sans acheter de matériel spécialisé.',
      ],
    },
    {
      kind: 'cards',
      title: 'Nos règles',
      cards: [
        {
          title: 'L’heure du serveur fait foi',
          text: 'Ni celle du téléphone, ni celle que l’on écrit. C’est la même pour l’employé et pour l’employeur.',
        },
        {
          title: 'Rien n’est effacé',
          text: 'Une erreur se corrige en ajoutant une ligne, avec le nom de celui qui l’a validée. L’original reste visible.',
        },
        {
          title: 'L’employé voit ses données',
          text: 'Son historique est dans son application. Un pointage contesté se discute avec les mêmes informations des deux côtés.',
        },
      ],
    },
    {
      kind: 'text',
      title: 'Ce que nous refusons',
      paragraphs: [],
      list: [
        '**La biométrie.** Vérifier une présence ne justifie pas de collecter des empreintes ou des visages.',
        '**Le suivi permanent.** La position est lue au moment du pointage, puis plus du tout.',
        '**La vente de données.** Les données des employés appartiennent à leur employeur et ne servent à aucune publicité.',
      ],
    },
    {
      kind: 'text',
      title: 'Où sont les données ?',
      paragraphs: [
        'Les serveurs sont situés en France. Une sauvegarde est faite chaque jour. Chaque entreprise cliente est isolée des autres. Les détails sont dans la [politique de confidentialité](/confidentialite) et le [contrat de traitement](/traitement-des-donnees).',
      ],
    },
    {
      kind: 'text',
      title: 'Nous joindre',
      paragraphs: [
        'Une question, une démonstration, un article à préparer ? [Écrivez-nous](/contact). Vous pouvez aussi suivre PointQR sur [LinkedIn](https://www.linkedin.com/company/pointqr/), [Instagram](https://www.instagram.com/pointqr.tech/) et [TikTok](https://www.tiktok.com/@pointqr.tech).',
      ],
    },
  ],
  cta: {
    title: 'Jugez sur pièce',
    text: 'L’offre gratuite couvre 5 employés, sans limite de durée. C’est assez pour se faire un avis.',
  },
};
