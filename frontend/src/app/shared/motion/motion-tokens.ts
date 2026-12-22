/** Motion tokens — keep in sync with the CSS variables in styles/tokens.css. */
export const DURATION = {
  instant: 100,
  fast: 160,
  base: 240,
  slow: 380,
  hero: 700,
} as const;

export type DurationToken = keyof typeof DURATION;

/** Default delay between siblings in staggered entrances (ms). */
export const STAGGER_MS = 35;

/** JS equivalent of the CSS out-expo curve, for requestAnimationFrame-driven tweens. */
export function easeOutExpo(t: number): number {
  return t >= 1 ? 1 : 1 - Math.pow(2, -10 * t);
}
