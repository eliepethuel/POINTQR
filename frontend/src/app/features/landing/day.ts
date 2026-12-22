/** The example day told by the home page: pure functions, so that the story can be tested. */

export type PersonState = 'waiting' | 'ontime' | 'late' | 'absent' | 'gone';

export interface Moment {
  /** Share of the scroll at which this moment starts (0 to 1). */
  readonly from: number;
  readonly time: string;
  readonly title: string;
  readonly text: string;
}

const at = (h: number, m = 0): number => h * 60 + m;

export const TEAM_SIZE = 60;
const START = at(7, 30);
const TOLERANCE = 10;
const MISSING = 4;
/** After this time, someone who has not come is missing. */
const MISSING_FROM = at(9);

export const MOMENTS: readonly Moment[] = [
  {
    from: 0,
    time: '7 h',
    title: 'La borne est prête',
    text: 'Le QR s’affiche à l’entrée, sur un écran que vous avez déjà. Il change toutes les 10 secondes.',
  },
  {
    from: 0.16,
    time: '7 h 30',
    title: 'Tout le monde arrive',
    text: 'Un scan par personne, en moins de 5 secondes. Chaque carré plein est un employé présent.',
  },
  {
    from: 0.42,
    time: '7 h 40',
    title: 'Les retards se voient',
    text: 'Une fois la tolérance passée, le carré change de couleur. Vous n’avez rien à calculer.',
  },
  {
    from: 0.62,
    time: '9 h',
    title: 'Vous savez qui manque',
    text: 'Les absents apparaissent en contour. Ils envoient leur justificatif depuis leur téléphone.',
  },
  {
    from: 0.8,
    time: '17 h',
    title: 'La journée est comptée',
    text: 'Les départs sont enregistrés à leur tour, et le rapport du mois se remplit tout seul.',
  },
];

/** Scroll position → minute of the day: slow when people arrive, quick when nothing happens. */
const KEYS: readonly (readonly [number, number])[] = [
  [0, at(7)],
  [0.16, at(7, 14)],
  [0.42, at(7, 40)],
  [0.62, at(9)],
  [0.8, at(17)],
  [0.96, at(17, 30)],
  [1, at(17, 30)],
];

export function minuteAt(progress: number): number {
  const p = Math.min(1, Math.max(0, progress));
  let minute = 0;
  let [x0, m0] = [0, 0];
  for (const [x1, m1] of KEYS) {
    if (p <= x1) return Math.round(x1 > x0 ? m0 + ((p - x0) / (x1 - x0)) * (m1 - m0) : m1);
    [x0, m0] = [x1, m1];
    minute = m1;
  }
  return minute;
}

export function momentAt(progress: number): number {
  return Math.max(0, MOMENTS.filter((m) => progress >= m.from).length - 1);
}

export function clockText(minute: number): string {
  return `${String(Math.floor(minute / 60)).padStart(2, '0')}:${String(minute % 60).padStart(2, '0')}`;
}

/** Same people at every visit; arrivals close to 7:30, a few late, a few missing. */
const PEOPLE = Array.from({ length: TEAM_SIZE }, (_, i) => {
  const mix = (i * 37 + 11) % TEAM_SIZE; // spreads neighbours apart
  if (mix < MISSING) return { arrives: Infinity, leaves: Infinity };
  const rank = (mix - MISSING) / (TEAM_SIZE - MISSING - 1);
  const arrives = rank < 0.86 ? at(7, 10) + (rank / 0.86) * 29 : at(7, 42) + (rank - 0.86) * 260;
  return { arrives: Math.round(arrives), leaves: at(17) + ((i * 23) % 30) };
});

export function teamAt(minute: number): PersonState[] {
  return PEOPLE.map(({ arrives, leaves }) => {
    if (minute >= leaves) return 'gone';
    if (minute >= arrives) return arrives > START + TOLERANCE ? 'late' : 'ontime';
    return minute >= MISSING_FROM ? 'absent' : 'waiting';
  });
}
