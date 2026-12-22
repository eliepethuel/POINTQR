import { presenceModules } from './presence-matrix';

const count = (list: readonly string[], state: string) => list.filter((s) => s === state).length;

describe('presenceModules', () => {
  it('draws one module per expected person', () => {
    const { modules, each } = presenceModules({ expected: 10, present: 6, late: 2, absent: 3 });
    expect(each).toBe(1);
    expect(modules).toHaveLength(10);
    expect(count(modules, 'ontime')).toBe(4);
    expect(count(modules, 'late')).toBe(2);
    expect(count(modules, 'absent')).toBe(3);
    expect(count(modules, 'excused')).toBe(1);
  });

  it('groups people in a large company but keeps every state visible', () => {
    const { modules, each } = presenceModules({
      expected: 2400,
      present: 2399,
      late: 1,
      absent: 1,
    });
    expect(each).toBe(10);
    expect(modules.length).toBeLessThanOrEqual(243);
    expect(count(modules, 'late')).toBe(1);
    expect(count(modules, 'absent')).toBe(1);
  });

  it('draws nothing on a day off', () => {
    expect(presenceModules({ expected: 0, present: 0, late: 0, absent: 0 }).modules).toEqual([]);
  });
});
