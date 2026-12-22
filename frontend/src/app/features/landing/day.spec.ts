import { MOMENTS, TEAM_SIZE, clockText, minuteAt, momentAt, teamAt } from './day';

const count = (minute: number, state: string) => teamAt(minute).filter((s) => s === state).length;

describe('The example day of the home page', () => {
  it('starts at 7:00 with nobody and never goes back in time', () => {
    expect(clockText(minuteAt(0))).toBe('07:00');
    expect(count(minuteAt(0), 'waiting')).toBe(TEAM_SIZE);
    let last = 0;
    for (let p = -0.1; p <= 1.1; p += 0.01) {
      expect(minuteAt(p)).toBeGreaterThanOrEqual(last);
      last = minuteAt(p);
    }
    expect(clockText(last)).toBe('17:30');
  });

  it('shows nobody late before the tolerance is over, and the missing ones from 9:00', () => {
    expect(count(7 * 60 + 40, 'late')).toBe(0);
    expect(count(7 * 60 + 40, 'ontime')).toBeGreaterThan(40);
    expect(count(9 * 60 - 1, 'absent')).toBe(0);
    expect(count(9 * 60, 'absent')).toBe(4);
    expect(count(9 * 60, 'late')).toBeGreaterThan(3);
    expect(count(9 * 60, 'waiting')).toBe(0);
  });

  it('ends with everybody gone, and tells each moment in turn', () => {
    expect(count(minuteAt(1), 'gone')).toBe(TEAM_SIZE - 4);
    expect(MOMENTS.map((m) => momentAt(m.from))).toEqual(MOMENTS.map((_, i) => i));
  });
});
