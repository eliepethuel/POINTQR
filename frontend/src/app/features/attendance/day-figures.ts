import type { CheckIn } from '../../api/models/check-in';

export interface HourBar {
  readonly hour: number;
  readonly entries: number;
  readonly exits: number;
  readonly refused: number;
}

export interface DayFigures {
  readonly people: number;
  readonly entries: number;
  readonly exits: number;
  readonly refused: number;
  readonly ignored: number;
  /** From the first to the last hour with a check-in, none skipped. */
  readonly hours: readonly HourBar[];
  /** Height of the tallest bar. */
  readonly peak: number;
  /** Why check-ins were refused, the most frequent first. */
  readonly reasons: readonly { label: string; count: number }[];
}

/** A day of check-ins in a few figures. */
export function dayFigures(rows: readonly CheckIn[]): DayFigures {
  const people = new Set<string>();
  const reasons = new Map<string, number>();
  const hours = new Map<number, { entries: number; exits: number; refused: number }>();
  let entries = 0;
  let exits = 0;
  let refused = 0;
  let ignored = 0;
  for (const c of rows) {
    if (c.result === 'ignored') {
      ignored += 1;
      continue;
    }
    const hour = new Date(c.effective_ts).getHours();
    const bar = hours.get(hour) ?? { entries: 0, exits: 0, refused: 0 };
    hours.set(hour, bar);
    if (c.result === 'refused') {
      refused += 1;
      bar.refused += 1;
      const label = c.refusal_label || 'Motif inconnu';
      reasons.set(label, (reasons.get(label) ?? 0) + 1);
      continue;
    }
    if (c.agent) people.add(c.agent);
    if (c.direction === 'in') {
      entries += 1;
      bar.entries += 1;
    } else {
      if (c.direction === 'out') exits += 1;
      bar.exits += 1;
    }
  }
  const known = [...hours.keys()];
  const first = Math.min(...known);
  const bars = known.length
    ? Array.from({ length: Math.max(...known) - first + 1 }, (_, i) => ({
        hour: first + i,
        ...(hours.get(first + i) ?? { entries: 0, exits: 0, refused: 0 }),
      }))
    : [];
  return {
    people: people.size,
    entries,
    exits,
    refused,
    ignored,
    hours: bars,
    peak: Math.max(1, ...bars.map((b) => b.entries + b.exits + b.refused)),
    reasons: [...reasons]
      .map(([label, count]) => ({ label, count }))
      .sort((a, b) => b.count - a.count),
  };
}
