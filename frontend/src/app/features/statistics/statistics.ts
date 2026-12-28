import type { WorkDaySummary } from '../../api/models/work-day-summary';

/** One bar or one point of a chart: a day, a week or a month. */
export interface Bucket {
  readonly start: string;
  readonly end: string;
  readonly label: string;
}

export type TrendRange = 'days' | 'weeks' | 'months';
export type ReportPeriod = 'week' | 'month' | 'last-month' | 'quarter';

export const TREND_RANGES: { value: TrendRange; label: string }[] = [
  { value: 'days', label: '7 jours' },
  { value: 'weeks', label: '8 semaines' },
  { value: 'months', label: '6 mois' },
];

export const REPORT_PERIODS: { value: ReportPeriod; label: string }[] = [
  { value: 'week', label: '7 jours' },
  { value: 'month', label: 'Ce mois' },
  { value: 'last-month', label: 'Mois dernier' },
  { value: 'quarter', label: '3 mois' },
];

export const iso = (d: Date): string =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

const addDays = (d: Date, n: number): Date =>
  new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);

const parse = (day: string): Date => {
  const [y = 0, m = 1, d = 1] = day.split('-').map(Number);
  return new Date(y, m - 1, d);
};

const text = (d: Date, options: Intl.DateTimeFormatOptions): string =>
  new Intl.DateTimeFormat('fr-FR', options).format(d);

/** Yesterday: today's absences are only known once the day is over, its rates would be too good. */
export const lastFullDay = (today = new Date()): Date => addDays(today, -1);

/** The points of a trend, oldest first; the last one holds the day given. */
export function trendBuckets(range: TrendRange, today = new Date()): Bucket[] {
  if (range === 'days') {
    return Array.from({ length: 7 }, (_, i) => {
      const day = addDays(today, i - 6);
      return { start: iso(day), end: iso(day), label: text(day, { weekday: 'short' }) };
    });
  }
  if (range === 'weeks') {
    const monday = addDays(today, -((today.getDay() + 6) % 7));
    return Array.from({ length: 8 }, (_, i) => {
      const first = addDays(monday, (i - 7) * 7);
      const last = addDays(first, 6);
      return {
        start: iso(first),
        end: iso(last > today ? today : last),
        label: text(first, { day: 'numeric', month: 'short' }),
      };
    });
  }
  return Array.from({ length: 6 }, (_, i) => {
    const first = new Date(today.getFullYear(), today.getMonth() + i - 5, 1);
    const last = new Date(first.getFullYear(), first.getMonth() + 1, 0);
    return {
      start: iso(first),
      end: iso(last > today ? today : last),
      label: text(first, { month: 'short' }),
    };
  });
}

/** First and last day of a report period, finished days only. */
export function reportBounds(
  period: ReportPeriod,
  today = new Date(),
): { start: string; end: string } {
  const y = today.getFullYear();
  const m = today.getMonth();
  const yesterday = lastFullDay(today);
  switch (period) {
    case 'week':
      return { start: iso(addDays(yesterday, -6)), end: iso(yesterday) };
    case 'month':
      // The first of the month has no finished day yet: it shows itself.
      return { start: iso(new Date(y, m, 1)), end: iso(today.getDate() === 1 ? today : yesterday) };
    case 'last-month':
      return { start: iso(new Date(y, m - 1, 1)), end: iso(new Date(y, m, 0)) };
    case 'quarter':
      return { start: iso(new Date(y, m - 2, 1)), end: iso(yesterday) };
  }
}

/** The days right before, as many of them: what a figure is compared with. */
export function previousBounds(bounds: { start: string; end: string }): {
  start: string;
  end: string;
} {
  const start = parse(bounds.start);
  const length = Math.round((parse(bounds.end).getTime() - start.getTime()) / 86_400_000) + 1;
  return { start: iso(addDays(start, -length)), end: iso(addDays(start, -1)) };
}

/** Cuts a period into readable points: days, or weeks when it is longer than five of them. */
export function periodBuckets(bounds: { start: string; end: string }): Bucket[] {
  const start = parse(bounds.start);
  const end = parse(bounds.end);
  const length = Math.round((end.getTime() - start.getTime()) / 86_400_000) + 1;
  const step = length <= 14 ? 1 : 7;
  const buckets: Bucket[] = [];
  // Weeks start on Mondays, so that two of them can be compared; the first may be shorter.
  let first = start;
  while (first <= end) {
    const next = step === 1 ? addDays(first, 1) : addDays(first, 7 - ((first.getDay() + 6) % 7));
    const last = addDays(next, -1) > end ? end : addDays(next, -1);
    buckets.push({
      start: iso(first),
      end: iso(last),
      label: text(
        first,
        step === 1 ? { weekday: 'short', day: 'numeric' } : { day: 'numeric', month: 'short' },
      ),
    });
    first = next;
  }
  return buckets;
}

/** Days when somebody was expected: worked, missed or excused. */
export const expectedDays = (s: WorkDaySummary): number =>
  s.present + s.absences + s.justified_absences;

/** Share of the expected days that were worked; null when nobody was expected. */
export function attendanceRate(s: WorkDaySummary): number | null {
  const expected = expectedDays(s);
  return expected ? (s.present / expected) * 100 : null;
}

/** Share of the worked days started on time; null when nobody came. */
export function punctualityRate(s: WorkDaySummary): number | null {
  return s.present ? ((s.present - s.late_count) / s.present) * 100 : null;
}

/** People ordered by a figure of their days: the most concerned first. */
export function rankAgents(
  days: readonly { agent: string; agent_name: string; unit_name: string; late_minutes: number }[],
): { agent: string; name: string; unit: string; count: number; minutes: number }[] {
  const people = new Map<
    string,
    { agent: string; name: string; unit: string; count: number; minutes: number }
  >();
  for (const d of days) {
    const p = people.get(d.agent) ?? {
      agent: d.agent,
      name: d.agent_name,
      unit: d.unit_name,
      count: 0,
      minutes: 0,
    };
    p.count += 1;
    p.minutes += d.late_minutes;
    people.set(d.agent, p);
  }
  return [...people.values()].sort((a, b) => b.count - a.count || b.minutes - a.minutes);
}
