import { routes } from '../../app.routes';

import { SOLID_KINDS, blocksOf, solidFor } from './models';

describe('solid models', () => {
  it.each(SOLID_KINDS)('%s is centred and fits its frame', (kind) => {
    const blocks = blocksOf(kind);
    for (const axis of [0, 1, 2] as const) {
      const low = Math.min(...blocks.map((b) => b[axis]));
      const high = Math.max(...blocks.map((b) => b[axis] + (b[axis + 3] as number)));
      expect(low + high).toBeCloseTo(0);
      expect(high - low).toBeLessThanOrEqual(6.2);
    }
  });

  it('gives an object of its own to every page of the signed-in spaces', () => {
    for (const space of ['app', 'plateforme']) {
      const pages = routes.find((r) => r.path === space)?.children ?? [];
      for (const page of pages.filter((p) => p.path && p.path !== '**')) {
        expect(solidFor(`/${space}/${page.path}`), page.path).not.toBe('logo');
      }
    }
  });

  it('prefers the most precise address', () => {
    expect(solidFor('/app/agents/import')).toBe('document');
    expect(solidFor('/plateforme')).toBe('dashboard');
    expect(solidFor('/ailleurs')).toBe('logo');
  });
});
