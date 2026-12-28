import { gaugeArcs } from './gauge';

describe('gaugeArcs', () => {
  it('lays the parts end to end and leaves the empty ones out', () => {
    const arcs = gaugeArcs(
      [
        { value: 30, tone: 'success' },
        { value: 0, tone: 'warning' },
        { value: 10, tone: 'danger' },
      ],
      40,
    );
    expect(arcs.map((a) => a.tone)).toEqual(['success', 'danger']);
    expect(arcs[1]?.start).toBe(75);
  });

  it('closes the ring for one part and stays empty without figures', () => {
    expect(gaugeArcs([{ value: 5, tone: 'success' }], 5)[0]?.length).toBe(100);
    expect(gaugeArcs([], 0)).toEqual([]);
  });

  it('keeps one person visible in a very large company', () => {
    const arcs = gaugeArcs([{ value: 1, tone: 'danger' }], 1000);
    expect(arcs[0]?.length).toBeGreaterThan(0);
  });
});
