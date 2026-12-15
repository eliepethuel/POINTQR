import type { CheckIn } from '../api/models/check-in';
import type { WorkDay } from '../api/models/work-day';

export type Period = 'month' | 'last-month' | 'three-months';

export const PERIODS: { value: Period; label: string }[] = [
  { value: 'month', label: 'Ce mois' },
  { value: 'last-month', label: 'Mois dernier' },
  { value: 'three-months', label: '3 mois' },
];

export const DAY_STATUS: Record<string, string> = {
  pending: 'En cours',
  present: 'À l’heure',
  late: 'En retard',
  late_justified: 'Retard justifié',
  absent: 'Absent',
  absent_justified: 'Absence justifiée',
  incomplete: 'Sortie manquante',
  holiday: 'Jour férié',
  off: 'Repos',
};

export const DIRECTION: Record<string, string> = {
  in: 'Entrée',
  out: 'Sortie',
  break_out: 'Début de pause',
  break_in: 'Fin de pause',
};

export const MODE: Record<string, string> = {
  A: 'QR de la borne',
  B: 'QR personnel',
  C: 'Badge',
  D: 'QR imprimé',
};

/** One day of the history: the computed day (if any) and every check-in of that date. */
export interface HistoryDay {
  readonly date: string;
  readonly workday: WorkDay | null;
  readonly checkins: readonly CheckIn[];
}

export interface HistorySummary {
  readonly worked: number;
  readonly late: number;
  readonly lateMinutes: number;
  readonly absences: number;
  readonly workedMinutes: number;
}

const iso = (d: Date): string =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/** First and last day of the period, in the phone's calendar (yyyy-mm-dd). */
export function periodBounds(period: Period, today = new Date()): { start: string; end: string } {
  const y = today.getFullYear();
  const m = today.getMonth();
  switch (period) {
    case 'month':
      return { start: iso(new Date(y, m, 1)), end: iso(today) };
    case 'last-month':
      return { start: iso(new Date(y, m - 1, 1)), end: iso(new Date(y, m, 0)) };
    case 'three-months':
      return { start: iso(new Date(y, m - 2, 1)), end: iso(today) };
  }
}

/** Local date (yyyy-mm-dd) of a check-in, as the agent lived it. */
export const dayOf = (timestamp: string): string => iso(new Date(timestamp));

/** Days with a computed day or at least one check-in, most recent first. */
export function groupDays(
  workdays: readonly WorkDay[],
  checkins: readonly CheckIn[],
): HistoryDay[] {
  const byDate = new Map<string, { workday: WorkDay | null; checkins: CheckIn[] }>();
  for (const workday of workdays) byDate.set(workday.date, { workday, checkins: [] });
  for (const checkin of checkins) {
    const date = dayOf(checkin.effective_ts);
    const entry = byDate.get(date) ?? { workday: null, checkins: [] };
    entry.checkins.push(checkin);
    byDate.set(date, entry);
  }
  return [...byDate.entries()]
    .sort(([a], [b]) => b.localeCompare(a))
    .map(([date, entry]) => ({
      date,
      workday: entry.workday,
      checkins: [...entry.checkins].sort((a, b) => a.effective_ts.localeCompare(b.effective_ts)),
    }));
}

const LATE = new Set(['late', 'late_justified']);

export function summarize(days: readonly HistoryDay[]): HistorySummary {
  let worked = 0;
  let late = 0;
  let lateMinutes = 0;
  let absences = 0;
  let workedMinutes = 0;
  for (const { workday } of days) {
    if (!workday) continue;
    if (workday.first_in) worked++;
    if (LATE.has(workday.status)) {
      late++;
      lateMinutes += workday.late_minutes;
    }
    if (workday.status === 'absent') absences++;
    workedMinutes += workday.worked_minutes;
  }
  return { worked, late, lateMinutes, absences, workedMinutes };
}

/** 0 → « 0 min », 45 → « 45 min », 495 → « 8 h 15 ». */
export function duration(minutes: number): string {
  if (minutes < 60) return `${minutes} min`;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return m ? `${h} h ${String(m).padStart(2, '0')}` : `${h} h`;
}
