import { unitLabel } from './org-unit';

describe('unitLabel', () => {
  it('names each kind of unit, and falls back to « service »', () => {
    expect(unitLabel('direction')).toBe('direction');
    expect(unitLabel('team')).toBe('équipe');
    expect(unitLabel('')).toBe('service');
    expect(unitLabel(null)).toBe('service');
  });
});
