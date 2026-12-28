import type { WorkDaySummary } from '../../api/models/work-day-summary';
import {
  attendanceRate,
  periodBuckets,
  previousBounds,
  punctualityRate,
  rankAgents,
  reportBounds,
  trendBuckets,
} from './statistics';

const summary = (patch: Partial<WorkDaySummary>): WorkDaySummary => ({
  days: 0,
  present: 0,
  late_count: 0,
  late_minutes: 0,
  early_leave_count: 0,
  early_leave_minutes: 0,
  absences: 0,
  justified_absences: 0,
  incomplete: 0,
  worked_minutes: 0,
  overtime_minutes: 0,
  ...patch,
});
const MONDAY = new Date(2026, 11, 28);

describe('attendance statistics', () => {
  it('ends every trend on the day given', () => {
    for (const range of ['days', 'weeks', 'months'] as const) {
      expect(trendBuckets(range, MONDAY).at(-1)?.end).toBe('2026-12-28');
    }
    expect(trendBuckets('weeks', MONDAY)[6]).toMatchObject({
      start: '2026-12-21',
      end: '2026-12-27',
    });
    expect(trendBuckets('months', MONDAY)[0]?.start).toBe('2026-07-01');
  });

  it('counts finished days only, except on the first of a month', () => {
    expect(reportBounds('month', MONDAY)).toEqual({ start: '2026-12-01', end: '2026-12-27' });
    expect(reportBounds('week', MONDAY)).toEqual({ start: '2026-12-21', end: '2026-12-27' });
    const first = reportBounds('month', new Date(2026, 11, 1));
    expect(first).toEqual({ start: '2026-12-01', end: '2026-12-01' });
  });

  it('compares a period with the same number of days before it', () => {
    expect(previousBounds({ start: '2026-12-22', end: '2026-12-28' })).toEqual({
      start: '2026-12-15',
      end: '2026-12-21',
    });
    expect(previousBounds(reportBounds('last-month', MONDAY)).end).toBe('2026-10-31');
  });

  it('cuts a month into weeks without losing or repeating a day', () => {
    const buckets = periodBuckets({ start: '2026-12-01', end: '2026-12-28' });
    expect(buckets[0]).toMatchObject({ start: '2026-12-01', end: '2026-12-06' });
    expect(buckets[1]?.start).toBe('2026-12-07');
    expect(buckets.at(-1)?.end).toBe('2026-12-28');
    expect(periodBuckets({ start: '2026-12-22', end: '2026-12-28' })).toHaveLength(7);
  });

  it('has no rate without expected or present people, rather than 0 or 100 %', () => {
    expect(attendanceRate(summary({}))).toBeNull();
    expect(punctualityRate(summary({ absences: 3 }))).toBeNull();
    expect(attendanceRate(summary({ present: 8, absences: 1, justified_absences: 1 }))).toBe(80);
    expect(punctualityRate(summary({ present: 8, late_count: 2 }))).toBe(75);
  });

  it('ranks people by number of days, then by minutes', () => {
    const day = (agent: string, late_minutes: number) => ({
      agent,
      agent_name: agent,
      unit_name: 'RH',
      late_minutes,
    });
    expect(rankAgents([day('a', 5), day('b', 50), day('c', 1), day('c', 1)])[0]).toMatchObject({
      agent: 'c',
      count: 2,
      minutes: 2,
    });
    expect(rankAgents([day('a', 5), day('b', 50)])[0]?.agent).toBe('b');
  });
});
