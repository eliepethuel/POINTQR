import { routes } from '../../app.routes';
import { GUIDES, TOPICS, TOPICS_FOR } from './guides';

/** Every path the router knows, children included (« /app/agents », « /installer »…). */
function knownPaths(): Set<string> {
  const found = new Set<string>();
  const walk = (list: typeof routes, prefix: string) => {
    for (const r of list) {
      const path = r.path ? `${prefix}/${r.path}` : prefix;
      found.add(path || '/');
      if (r.children) walk(r.children, path);
    }
  };
  walk(routes, '');
  return found;
}

describe('guides', () => {
  it('have unique ids, steps and a known topic', () => {
    const ids = GUIDES.map((g) => g.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const g of GUIDES) {
      expect(g.steps.length).toBeGreaterThan(0);
      expect(TOPICS.some((t) => t.id === g.topic)).toBe(true);
    }
  });

  it('link only to screens that exist', () => {
    const paths = knownPaths();
    for (const g of GUIDES) {
      if (g.link) expect(paths.has(g.link.path)).toBe(true);
    }
  });

  it('give agents their own topics only', () => {
    expect(TOPICS_FOR.agent).toEqual(['start', 'agent']);
    expect(GUIDES.filter((g) => g.topic === 'agent').length).toBeGreaterThan(5);
  });
});
