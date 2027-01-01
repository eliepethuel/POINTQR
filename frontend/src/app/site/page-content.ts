import type { PageKey } from './pages';

/**
 * Words of a public page. In the texts, `[label](/address)` makes a link and `**words**` a strong
 * passage (rich-text.ts). Every statement must be true of the product as it is today.
 */
export interface PageContent {
  readonly page: PageKey;
  readonly kicker: string;
  readonly title: string;
  readonly lead: string;
  readonly shot?: Shot;
  readonly blocks: readonly Block[];
  readonly cta: { readonly title: string; readonly text: string };
}

/** A real screen of PointQR, with a fictitious company (public/site, npm run content:images). */
export interface Shot {
  readonly name: string;
  readonly alt: string;
  readonly caption?: string;
  readonly width: number;
  readonly height: number;
}

export type Block =
  | {
      readonly kind: 'text';
      readonly title: string;
      readonly paragraphs: readonly string[];
      readonly list?: readonly string[];
      readonly shot?: Shot;
    }
  | {
      readonly kind: 'cards';
      readonly title: string;
      readonly lead?: string;
      readonly cards: readonly { readonly title: string; readonly text: string }[];
    }
  | {
      readonly kind: 'steps';
      readonly title: string;
      readonly lead?: string;
      readonly steps: readonly { readonly title: string; readonly text: string }[];
    }
  | {
      readonly kind: 'table';
      readonly title: string;
      readonly lead?: string;
      readonly head: readonly string[];
      readonly rows: readonly (readonly string[])[];
    }
  | {
      readonly kind: 'faq';
      readonly title: string;
      readonly items: readonly { readonly q: string; readonly a: string }[];
    }
  | { readonly kind: 'pricing'; readonly title: string; readonly lead?: string };

const desktop = (name: string, alt: string, caption?: string): Shot => ({
  name,
  alt,
  caption,
  width: 1280,
  height: 800,
});

/** Screens used by the pages: one description each, wherever they are shown. */
export const SHOTS = {
  dashboard: desktop(
    'tableau-de-bord',
    'Tableau de bord PointQR : 43 présents sur 46 attendus, 4 retards, 3 absences et le flux des arrivées',
    'Le tableau de bord du matin, avec une entreprise fictive.',
  ),
  kiosk: {
    name: 'borne-qr',
    alt: 'Écran de la borne PointQR : grand QR code, heure 07:54:15 et bouton pour scanner un badge',
    caption: 'La borne : n’importe quel écran avec un navigateur.',
    width: 1280,
    height: 889,
  },
  phone: {
    name: 'telephone-confirmation',
    alt: 'Téléphone de l’employé après le scan : 07:54, à l’heure, entrée enregistrée avec l’heure du serveur',
    caption: 'Ce que voit l’employé après son scan.',
    width: 390,
    height: 844,
  },
  requests: desktop(
    'demandes',
    'Liste des demandes à traiter dans PointQR : absence pour raison de santé, retards, boutons Valider et Refuser',
    'Les demandes des employés, à valider ou à refuser.',
  ),
  schedules: desktop(
    'horaires',
    'Horaires dans PointQR : agence 08:00 à 17:00, équipe de nuit 20:00 à 06:00, journée 07:30 à 16:30, et jours fériés',
    'Journée, nuit, agence : chaque équipe a son horaire.',
  ),
  reports: desktop(
    'rapports',
    'Rapports PointQR : taux de présence, ponctualité, absences et heures travaillées du mois',
    'Les chiffres du mois, avant l’export.',
  ),
  payroll: {
    name: 'export-paie',
    alt: 'Fichier Excel exporté de PointQR : jours travaillés, absences, minutes de retard, heures travaillées et heures supplémentaires par employé',
    caption: 'Le fichier Excel des éléments variables de paie.',
    width: 1280,
    height: 720,
  },
  checkins: desktop(
    'pointages',
    'Journal des pointages PointQR : heure, employé, sens, mode, site et résultat de chaque passage',
    'Chaque passage, avec son heure, son site et son résultat.',
  ),
} as const satisfies Record<string, Shot>;
