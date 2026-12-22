/**
 * The objects of PointQR in three dimensions, built from blocks like the logo from its modules.
 * A block: x (right), y (up), z (towards the viewer), width, height, depth, tone. The order is the
 * order of assembly. Models are centred when drawn: only relative positions matter.
 */
export type Tone = 'accent' | 'lime' | 'soft' | 'dark' | 'ok' | 'paper';
export type Block = readonly [
  x: number,
  y: number,
  z: number,
  w: number,
  h: number,
  d: number,
  tone: Tone,
];

/** A row of a list: a slab and the module that says it is handled. */
const row = (y: number, tone: Tone): Block[] => [
  [-2.3, y, -0.5, 4.6, 1.1, 1, 'soft'],
  [-1.95, y + 0.28, 0.5, 0.55, 0.55, 0.2, tone],
];
const person = (x: number, z: number, tone: Tone): Block[] => [
  [x, 0, z, 1.3, 1.8, 0.9, tone],
  [x + 0.2, 1.95, z, 0.9, 0.9, 0.9, 'paper'],
];
const book = (y: number, x: number, tone: Tone): Block[] => [
  [x, y, -1.4, 3.8, 0.9, 2.8, tone],
  [x + 0.2, y + 0.2, -1.3, 3.68, 0.5, 2.78, 'paper'],
];

const MODELS = {
  logo: [
    [-2.9, 0, -0.5, 0.9, 0.9, 1, 'accent'],
    [-2.9, 1.25, -0.5, 0.9, 0.9, 1, 'accent'],
    [-2.9, 2.5, -0.5, 0.9, 0.9, 1, 'accent'],
    [-2.9, 3.75, -0.5, 0.9, 0.9, 1, 'accent'],
    [-1.5, 1.25, -0.5, 3.4, 0.62, 1, 'accent'],
    [-1.47, 1.8, -0.47, 0.59, 2.3, 0.94, 'accent'],
    [1.28, 1.8, -0.47, 0.59, 2.3, 0.94, 'accent'],
    [-1.5, 4.03, -0.5, 3.4, 0.62, 1, 'accent'],
    [-0.4, 2.35, -0.5, 1.2, 1.2, 1, 'lime'],
    [1.0, 0, -0.5, 0.9, 0.9, 1, 'lime'],
  ],
  lock: [
    [-1.57, 2.9, -0.37, 0.72, 1.6, 0.74, 'paper'],
    [0.85, 2.9, -0.37, 0.72, 1.6, 0.74, 'paper'],
    [-1.6, 4.3, -0.4, 3.2, 0.75, 0.8, 'paper'],
    [-2.2, 0, -1, 4.4, 3, 2, 'accent'],
    [-0.4, 1.35, 1, 0.8, 0.8, 0.2, 'lime'],
    [-0.18, 0.75, 1, 0.36, 0.6, 0.2, 'lime'],
  ],
  building: [
    [-1.8, 0, -1.6, 3.6, 1, 3.2, 'accent'],
    [-0.45, 0, 1.6, 0.9, 0.8, 0.25, 'lime'],
    [-1.65, 1, -1.45, 3.3, 0.3, 2.9, 'paper'],
    [-1.8, 1.3, -1.6, 3.6, 1, 3.2, 'accent'],
    [-1.65, 2.3, -1.45, 3.3, 0.3, 2.9, 'paper'],
    [-1.8, 2.6, -1.6, 3.6, 1, 3.2, 'accent'],
    [-1.65, 3.6, -1.45, 3.3, 0.3, 2.9, 'paper'],
    [-1.8, 3.9, -1.6, 3.6, 1, 3.2, 'accent'],
    [-0.6, 4.9, -0.6, 1.2, 1.2, 1.2, 'lime'],
  ],
  people: [
    ...person(-2.4, -0.6, 'accent'),
    ...person(1.1, -0.6, 'accent'),
    ...person(-0.65, 0.7, 'lime'),
  ],
  person: [
    [-2.2, 0, -0.3, 4.4, 4.6, 0.6, 'soft'],
    [-1.1, 0.7, 0.3, 2.2, 1.4, 0.5, 'accent'],
    [-0.65, 2.3, 0.3, 1.3, 1.3, 0.5, 'paper'],
    [1.2, 3.7, 0.3, 0.6, 0.6, 0.3, 'lime'],
  ],
  chat: [
    [-1.7, 0, -0.6, 1, 1, 1.2, 'accent'],
    [-2.5, 1, -0.6, 5, 3.2, 1.2, 'accent'],
    [-1.6, 2.2, 0.6, 0.7, 0.7, 0.25, 'lime'],
    [-0.35, 2.2, 0.6, 0.7, 0.7, 0.25, 'lime'],
    [0.9, 2.2, 0.6, 0.7, 0.7, 0.25, 'lime'],
  ],
  phone: [
    [-1.5, 0, -0.3, 3, 5.4, 0.6, 'dark'],
    [-1.25, 0.4, 0.3, 2.5, 4.6, 0.1, 'accent'],
    [-0.85, 2.9, 0.4, 0.7, 0.7, 0.25, 'paper'],
    [0.15, 2.9, 0.4, 0.7, 0.7, 0.25, 'paper'],
    [-0.85, 1.9, 0.4, 0.7, 0.7, 0.25, 'paper'],
    [0.15, 1.9, 0.4, 0.7, 0.7, 0.25, 'lime'],
  ],
  kiosk: [
    [-1.5, 0, -1, 3, 0.35, 2, 'paper'],
    [-0.3, 0.35, -0.3, 0.6, 1.4, 0.6, 'paper'],
    [-2.4, 1.75, -0.3, 4.8, 3.6, 0.6, 'dark'],
    [-1.4, 3.7, 0.3, 1, 1, 0.25, 'paper'],
    [0.4, 3.7, 0.3, 1, 1, 0.25, 'paper'],
    [-1.4, 2.3, 0.3, 1, 1, 0.25, 'paper'],
    [0.6, 2.5, 0.3, 0.6, 0.6, 0.25, 'lime'],
  ],
  chart: [
    [-2.6, 0, -0.6, 1, 1.4, 1.2, 'accent'],
    [-1.25, 0, -0.6, 1, 2.6, 1.2, 'accent'],
    [0.1, 0, -0.6, 1, 2.1, 1.2, 'accent'],
    [1.45, 0, -0.6, 1, 4.2, 1.2, 'lime'],
  ],
  dashboard: [
    [-2.6, 0, -0.3, 5.2, 4.2, 0.6, 'soft'],
    [-2.1, 2.3, 0.3, 1.9, 1.4, 0.35, 'accent'],
    [0.2, 2.3, 0.3, 1.9, 1.4, 0.35, 'ok'],
    [-2.1, 0.5, 0.3, 0.8, 0.8, 0.35, 'accent'],
    [-1, 0.5, 0.3, 0.8, 1.3, 0.35, 'accent'],
    [0.1, 0.5, 0.3, 0.8, 1, 0.35, 'accent'],
    [1.2, 0.5, 0.3, 0.8, 1.5, 0.35, 'lime'],
  ],
  calendar: [
    [-2.4, 0, -0.5, 4.8, 3.6, 1, 'paper'],
    [-2.4, 3.6, -0.5, 4.8, 1.1, 1, 'accent'],
    [-1.8, 2, 0.5, 0.9, 0.9, 0.2, 'accent'],
    [-0.45, 2, 0.5, 0.9, 0.9, 0.2, 'accent'],
    [0.9, 2, 0.5, 0.9, 0.9, 0.2, 'accent'],
    [-1.8, 0.65, 0.5, 0.9, 0.9, 0.2, 'accent'],
    [-0.45, 0.65, 0.5, 0.9, 0.9, 0.2, 'lime'],
  ],
  clock: [
    [-2.3, 0, -0.6, 4.6, 4.6, 1.2, 'accent'],
    [-1.8, 0.5, 0.6, 3.6, 3.6, 0.15, 'paper'],
    [-0.2, 2.2, 0.75, 0.4, 1.4, 0.15, 'dark'],
    [0.2, 2.2, 0.75, 1.1, 0.4, 0.15, 'dark'],
    [-0.2, 0.7, 0.75, 0.4, 0.4, 0.15, 'lime'],
  ],
  list: [...row(0, 'ok'), ...row(1.45, 'ok'), ...row(2.9, 'lime')],
  document: [
    [-1.8, 0, -0.35, 3.6, 5, 0.7, 'paper'],
    [-1.3, 3.8, 0.35, 1.8, 0.45, 0.15, 'accent'],
    [-1.3, 3, 0.35, 2.6, 0.3, 0.15, 'soft'],
    [-1.3, 2.4, 0.35, 2.6, 0.3, 0.15, 'soft'],
    [0.2, 0.6, 0.35, 1.1, 1.1, 0.25, 'lime'],
  ],
  sites: [
    [-2.7, 0, -2, 5.4, 0.35, 4, 'soft'],
    [-2.1, 0.35, -1.4, 1.4, 1.7, 1.4, 'accent'],
    [0.5, 0.35, -1.5, 1.6, 3.1, 1.5, 'accent'],
    [-0.9, 0.35, 0.6, 1.3, 1.1, 1.1, 'accent'],
    [0.95, 3.45, -1.1, 0.7, 0.7, 0.7, 'lime'],
  ],
  tree: [
    [-0.8, 3.1, -0.6, 1.6, 1.3, 1.2, 'lime'],
    [-0.15, 2.3, -0.15, 0.3, 0.8, 0.3, 'paper'],
    [-2.2, 2, -0.15, 4.4, 0.3, 0.3, 'paper'],
    [-2.8, 0.4, -0.6, 1.4, 1.3, 1.2, 'accent'],
    [-0.7, 0.4, -0.6, 1.4, 1.3, 1.2, 'accent'],
    [1.4, 0.4, -0.6, 1.4, 1.3, 1.2, 'accent'],
  ],
  card: [
    [-2.7, 0, -0.35, 5.4, 3.6, 0.7, 'accent'],
    [-2.7, 2.3, 0.35, 5.4, 0.65, 0.05, 'dark'],
    [-2.1, 0.7, 0.35, 1.1, 0.9, 0.2, 'lime'],
    [0.4, 0.8, 0.35, 1.7, 0.35, 0.1, 'paper'],
  ],
  settings: [
    [-2.5, 0.35, -0.25, 5, 0.5, 0.5, 'soft'],
    [-1.7, 0, -0.6, 1.2, 1.2, 1.2, 'accent'],
    [-2.5, 2.05, -0.25, 5, 0.5, 0.5, 'soft'],
    [0.7, 1.7, -0.6, 1.2, 1.2, 1.2, 'lime'],
    [-2.5, 3.75, -0.25, 5, 0.5, 0.5, 'soft'],
    [-0.8, 3.4, -0.6, 1.2, 1.2, 1.2, 'accent'],
  ],
  books: [...book(0, -2, 'accent'), ...book(1, -1.7, 'ok'), ...book(2, -2.1, 'lime')],
  shield: [
    [-0.7, 0, -0.5, 1.4, 0.9, 1, 'accent'],
    [-1.5, 0.9, -0.5, 3, 1, 1, 'accent'],
    [-2.2, 1.9, -0.5, 4.4, 2.9, 1, 'accent'],
    [-1.2, 2.5, 0.5, 0.7, 0.7, 0.25, 'lime'],
    [-0.5, 1.8, 0.5, 0.7, 0.7, 0.25, 'lime'],
    [0.2, 2.5, 0.5, 0.7, 0.7, 0.25, 'lime'],
    [0.9, 3.2, 0.5, 0.7, 0.7, 0.25, 'lime'],
  ],
  gift: [
    [-2, 0, -1.8, 4, 2.6, 3.6, 'accent'],
    [-0.4, 0, 1.8, 0.8, 2.6, 0.1, 'lime'],
    [-2.25, 2.6, -2.05, 4.5, 0.9, 4.1, 'accent'],
    [-0.4, 2.6, 2.05, 0.8, 0.9, 0.1, 'lime'],
    [-0.4, 3.5, -2.05, 0.8, 0.12, 4.1, 'lime'],
    [-0.9, 3.62, -0.4, 1.8, 0.8, 0.8, 'lime'],
  ],
  server: [
    [-2.2, 0, -1.4, 4.4, 1.2, 2.8, 'soft'],
    [-1.7, 0.4, 1.4, 0.45, 0.45, 0.12, 'ok'],
    [-2.2, 1.5, -1.4, 4.4, 1.2, 2.8, 'soft'],
    [-1.7, 1.9, 1.4, 0.45, 0.45, 0.12, 'ok'],
    [-2.2, 3, -1.4, 4.4, 1.2, 2.8, 'accent'],
    [-1.7, 3.4, 1.4, 0.45, 0.45, 0.12, 'lime'],
  ],
  window: [
    [-2.7, 0, -0.3, 5.4, 3.4, 0.6, 'paper'],
    [-2.7, 3.4, -0.3, 5.4, 0.9, 0.6, 'accent'],
    [-2.2, 1.9, 0.3, 2.3, 0.9, 0.2, 'dark'],
    [-2.2, 0.6, 0.3, 1.5, 0.7, 0.2, 'lime'],
    [0.6, 0.6, 0.3, 1.6, 2.2, 0.3, 'accent'],
  ],
  empty: [
    [-2.4, 0, -2.4, 4.8, 0.4, 4.8, 'soft'],
    [-1.9, 0.4, -1.9, 1, 0.8, 1, 'accent'],
    [0.9, 0.4, -1.9, 1, 0.8, 1, 'accent'],
    [-0.5, 0.4, -0.5, 1, 0.8, 1, 'lime'],
    [-1.9, 0.4, 0.9, 1, 0.8, 1, 'accent'],
  ],
} satisfies Record<string, readonly Block[]>;

export type SolidKind = keyof typeof MODELS;
export const SOLID_KINDS = Object.keys(MODELS) as SolidKind[];

/** The blocks of a model, moved so that its middle is at the origin. */
export function blocksOf(kind: SolidKind): Block[] {
  const blocks: readonly Block[] = MODELS[kind];
  const middle = (at: 0 | 1 | 2, size: 3 | 4 | 5) =>
    (Math.min(...blocks.map((b) => b[at])) + Math.max(...blocks.map((b) => b[at] + b[size]))) / 2;
  const [cx, cy, cz] = [middle(0, 3), middle(1, 4), middle(2, 5)];
  return blocks.map(([x, y, z, w, h, d, tone]) => [x - cx, y - cy, z - cz, w, h, d, tone]);
}

/** The object of each page, by address: the first matching prefix wins. */
const PAGES: readonly (readonly [prefix: string, kind: SolidKind])[] = [
  ['/app/tableau-de-bord', 'dashboard'],
  ['/app/pointages', 'clock'],
  ['/app/demandes', 'list'],
  ['/app/rapports', 'chart'],
  ['/app/agents/import', 'document'],
  ['/app/agents', 'people'],
  ['/app/organisation', 'tree'],
  ['/app/adhesions', 'person'],
  ['/app/sites', 'sites'],
  ['/app/horaires', 'calendar'],
  ['/app/bornes', 'kiosk'],
  ['/app/telephones', 'phone'],
  ['/app/utilisateurs', 'lock'],
  ['/app/abonnement', 'card'],
  ['/app/parametres', 'settings'],
  ['/app/guides', 'books'],
  ['/app/aide', 'books'],
  ['/app/assistance', 'chat'],
  ['/app/mon-historique', 'calendar'],
  ['/app/demarrage', 'building'],
  ['/plateforme/entreprises', 'building'],
  ['/plateforme/offres', 'gift'],
  ['/plateforme/paiements', 'card'],
  ['/plateforme/renouvellements', 'calendar'],
  ['/plateforme/equipe', 'people'],
  ['/plateforme/utilisateurs', 'lock'],
  ['/plateforme/factures', 'document'],
  ['/plateforme/support', 'chat'],
  ['/plateforme/communication', 'chat'],
  ['/plateforme/technique', 'server'],
  ['/plateforme/analyses', 'chart'],
  ['/plateforme/promotions', 'gift'],
  ['/plateforme/site', 'window'],
  ['/plateforme/parametres', 'settings'],
  ['/plateforme/profil', 'person'],
  ['/plateforme/journal', 'shield'],
  ['/plateforme', 'dashboard'],
];

export function solidFor(url: string): SolidKind {
  return PAGES.find(([prefix]) => url.startsWith(prefix))?.[1] ?? 'logo';
}
