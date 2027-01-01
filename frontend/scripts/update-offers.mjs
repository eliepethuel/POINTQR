// Takes a new copy of the published offers: npm run content:offers
// The prices on the site are always read live; this copy is what the prerendered pages (search
// engines, first paint) show before the answer of the API. Run it after a change of prices.
import { writeFileSync } from 'node:fs';

const source = process.argv[2] ?? 'https://pointqr.tech/api/v1/offers/';
const response = await fetch(source);
if (!response.ok) throw new Error(`${source}: ${response.status}`);
const offers = await response.json();
if (!Array.isArray(offers) || !offers.length) throw new Error('No published offer');
writeFileSync(
  new URL('../src/app/site/offers-snapshot.ts', import.meta.url),
  `import type { Offer } from '../api/models/offer';

/** Published offers, copied by \`npm run content:offers\`: do not edit by hand. */
export const OFFERS_SNAPSHOT: readonly Offer[] = ${JSON.stringify(offers)};
`,
);
console.log(`${offers.length} offers copied from ${source}`);
