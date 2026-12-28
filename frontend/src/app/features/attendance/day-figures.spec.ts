import type { CheckIn } from '../../api/models/check-in';
import { dayFigures } from './day-figures';

const at = (hour: number, patch: Partial<CheckIn>): CheckIn =>
  ({
    agent: 'a',
    direction: 'in',
    result: 'accepted',
    refusal_label: '',
    effective_ts: new Date(2026, 11, 28, hour, 5).toISOString(),
    ...patch,
  }) as CheckIn;

describe('dayFigures', () => {
  it('counts people once, whatever the number of times they clocked in', () => {
    const f = dayFigures([at(7, {}), at(12, { direction: 'out' }), at(7, { agent: 'b' })]);
    expect(f).toMatchObject({ people: 2, entries: 2, exits: 1, refused: 0 });
    expect(f.hours.map((h) => h.hour)).toEqual([7, 8, 9, 10, 11, 12]);
    expect(f.peak).toBe(2);
  });

  it('keeps refusals and duplicates apart, with the most frequent reason first', () => {
    const f = dayFigures([
      at(8, { result: 'refused', refusal_label: 'Hors zone' }),
      at(8, { result: 'refused', refusal_label: 'QR expiré' }),
      at(9, { result: 'refused', refusal_label: 'QR expiré' }),
      at(9, { result: 'ignored' }),
    ]);
    expect(f).toMatchObject({ people: 0, entries: 0, refused: 3, ignored: 1 });
    expect(f.reasons[0]).toEqual({ label: 'QR expiré', count: 2 });
  });

  it('is empty for a day without check-ins', () => {
    expect(dayFigures([])).toMatchObject({ people: 0, hours: [], peak: 1 });
  });
});
