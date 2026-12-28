import { monthCells } from './month-calendar';

describe('monthCells', () => {
  it('starts weeks on Monday and finds each known day', () => {
    const day = { date: '2026-12-28', status: 'late', label: 'En retard' };
    const cells = monthCells('2026-12-01', [day]);
    expect(cells.indexOf(null)).toBe(0); // 1 December 2026 is a Tuesday
    expect(cells).toHaveLength(32);
    expect(cells.find((c) => c?.date === day.date)?.day).toBe(day);
    expect(cells.at(-1)?.number).toBe(31);
  });

  it('knows leap years', () => {
    expect(monthCells('2028-02-01', []).at(-1)?.number).toBe(29);
  });
});
