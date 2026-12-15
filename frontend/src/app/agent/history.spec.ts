import type { CheckIn } from '../api/models/check-in';
import type { WorkDay } from '../api/models/work-day';
import { duration, groupDays, periodBounds, summarize } from './history';

const day = (date: string, changes: Partial<WorkDay> = {}): WorkDay =>
  ({
    id: date,
    date,
    status: 'present',
    first_in: `${date}T07:25:00Z`,
    last_out: `${date}T16:35:00Z`,
    late_minutes: 0,
    worked_minutes: 480,
    ...changes,
  }) as WorkDay;

const checkin = (id: string, at: string, changes: Partial<CheckIn> = {}): CheckIn =>
  ({ id, effective_ts: at, direction: 'in', result: 'accepted', ...changes }) as CheckIn;

describe('periodBounds', () => {
  const today = new Date(2026, 11, 15); // 15 December 2026

  it('covers this month, last month and the last three months', () => {
    expect(periodBounds('month', today)).toEqual({ start: '2026-12-01', end: '2026-12-15' });
    expect(periodBounds('last-month', today)).toEqual({ start: '2026-11-01', end: '2026-11-30' });
    expect(periodBounds('three-months', today)).toEqual({ start: '2026-10-01', end: '2026-12-15' });
  });

  it('crosses the new year', () => {
    expect(periodBounds('last-month', new Date(2027, 0, 10))).toEqual({
      start: '2026-12-01',
      end: '2026-12-31',
    });
  });
});

describe('groupDays', () => {
  it('puts each check-in under its day, most recent day first, check-ins in time order', () => {
    const days = groupDays(
      [day('2026-12-14'), day('2026-12-15')],
      [
        checkin('out', '2026-12-15T16:35:00'),
        checkin('in', '2026-12-15T07:25:00'),
        checkin('refused', '2026-12-13T08:00:00', { result: 'refused' }),
      ],
    );
    expect(days.map((d) => d.date)).toEqual(['2026-12-15', '2026-12-14', '2026-12-13']);
    expect(days[0]?.checkins.map((c) => c.id)).toEqual(['in', 'out']);
    // A refused check-in alone still shows its day, without a computed day.
    expect(days[2]?.workday).toBeNull();
  });
});

describe('summarize', () => {
  it('counts worked days, lateness, absences and worked time', () => {
    const s = summarize(
      groupDays(
        [
          day('2026-12-11'),
          day('2026-12-12', { status: 'late', late_minutes: 22, worked_minutes: 458 }),
          day('2026-12-14', { status: 'absent', first_in: null, worked_minutes: 0 }),
        ],
        [],
      ),
    );
    expect(s).toEqual({ worked: 2, late: 1, lateMinutes: 22, absences: 1, workedMinutes: 938 });
  });
});

describe('duration', () => {
  it('reads like a person would say it', () => {
    expect(duration(0)).toBe('0 min');
    expect(duration(45)).toBe('45 min');
    expect(duration(480)).toBe('8 h');
    expect(duration(495)).toBe('8 h 15');
  });
});
