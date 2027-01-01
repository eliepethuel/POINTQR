// What a search engine will receive, checked on the built pages: npm run check:seo (after a build)
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

import { SITE_URL } from '../src/app/core/seo/seo.ts';
import { PAGES } from '../src/app/site/pages.ts';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const DIST = join(ROOT, 'dist/pointqr/browser');
const read = (path) => readFileSync(join(ROOT, path), 'utf8');
const problems = [];
const expect = (where, ok, what) => ok || problems.push(`${where}: ${what}`);

const decode = (text) =>
  text
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&nbsp;/g, '\u00a0')
    .replace(/&amp;/g, '&');
const meta = (html, name) =>
  decode(html.match(new RegExp(`<meta (?:name|property)="${name}" content="([^"]*)"`))?.[1] ?? '');

const files = readdirSync(DIST, { recursive: true })
  .filter((f) => f.endsWith('index.html'))
  .map((f) => f.split(sep).join('/'));
const pathOf = (file) => file.replace(/\/?index\.html$/, '');
const pages = new Map(files.map((f) => [pathOf(f), readFileSync(join(DIST, f), 'utf8')]));

/** The rule of nginx for the pages of the application (noindex header). */
const rule = read('nginx/default.conf').match(/location ~ (\^\/\(\?:app\|\S+) \{/)?.[1];
if (!rule) throw new Error('nginx/default.conf: the rule of the application is missing');
const isApplication = (path) => new RegExp(rule).test(path);

// 1. Every public page.
const titles = new Map();
const descriptions = new Map();
for (const [path, html] of pages) {
  const where = `/${path}`;
  const title = decode(html.match(/<title>([^<]*)<\/title>/)?.[1] ?? '');
  const description = meta(html, 'description');
  expect(where, title.length >= 20 && title.length <= 65, `title of ${title.length} characters`);
  expect(
    where,
    description.length >= 70 && description.length <= 160,
    `description of ${description.length} characters`,
  );
  expect(where, !titles.has(title), `same title as ${titles.get(title)}`);
  expect(
    where,
    !descriptions.has(description),
    `same description as ${descriptions.get(description)}`,
  );
  titles.set(title, where);
  descriptions.set(description, where);

  const canonicals = [...html.matchAll(/<link rel="canonical" href="([^"]*)"/g)];
  expect(where, canonicals.length === 1, `${canonicals.length} canonical addresses`);
  expect(where, canonicals[0]?.[1] === `${SITE_URL}/${path}`, `canonical ${canonicals[0]?.[1]}`);
  const robots = meta(html, 'robots');
  expect(where, robots.startsWith('index'), `robots « ${robots} »`);
  expect(where, meta(html, 'og:url') === `${SITE_URL}/${path}`, 'og:url');
  expect(where, meta(html, 'og:title') === title, 'og:title');
  const image = meta(html, 'og:image').replace(SITE_URL, '');
  expect(where, image && existsSync(join(DIST, image)), `og:image ${image} does not exist`);

  const body = html
    .slice(html.indexOf('<body'))
    .replace(/<(script|style|noscript)[\s\S]*?<\/\1>/g, '');
  const headings = [...body.matchAll(/<h([1-6])[\s>]/g)].map(([, level]) => Number(level));
  expect(where, headings.filter((h) => h === 1).length === 1, 'exactly one H1');
  headings.forEach((h, i) =>
    expect(where, i === 0 || h <= headings[i - 1] + 1, `H${headings[i - 1]} followed by H${h}`),
  );
  for (const [tag] of body.matchAll(/<img\b[^>]*>/g))
    expect(where, /\balt[=\s>]/.test(tag), `image without alt: ${tag.slice(0, 90)}`);
  const words = body.replace(/<[^>]+>/g, ' ').split(/\s+/).length;
  expect(where, words > 60, `only ${words} words without JavaScript`);

  const data = html.match(/type="application\/ld\+json">([\s\S]*?)<\/script>/)?.[1];
  expect(where, data, 'no structured data');
  if (data) {
    const graph = JSON.parse(data)['@graph'];
    const text = JSON.stringify(graph);
    expect(
      where,
      !/"(?:aggregateRating|review)"/.test(text),
      'rating or review in the structured data',
    );
    const crumbs = graph.find((n) => n['@type'] === 'BreadcrumbList');
    if (path) expect(where, crumbs?.itemListElement.at(-1).item === `${SITE_URL}/${path}`, 'trail');
    for (const node of graph)
      for (const value of Object.values(node))
        expect(where, value != null && value !== '', `empty value in ${node['@type']}`);
  }

  // Links to pages of the site: none of them may lead nowhere.
  for (const [, href] of body.matchAll(/<a\b[^>]*\bhref="(\/[^"]*)"/g)) {
    const target = href.replace(/[?#].*$/, '').slice(1);
    expect(where, pages.has(target) || isApplication(`/${target}`), `dead link ${href}`);
  }
}

// 2. Nothing else is public: routes, nginx and sitemap say the same thing.
for (const [path] of pages) expect(`/${path}`, !isApplication(`/${path}`), 'public and private');

const routes = read('src/app/app.routes.ts');
const root = routes.slice(routes.indexOf('export const routes'));
for (const [, path, rest] of root.matchAll(/^ {4}path: '([^']+)',\n([\s\S]*?)^ {2}\},/gm)) {
  if (/^ {4}data: \{ seo:/m.test(rest)) continue;
  const example = `/${path.replace(/:\w+/g, 'x')}`;
  expect(example, isApplication(example), 'private route missing in nginx/default.conf');
}

const sitemap = read('public/sitemap.xml');
const listed = [...sitemap.matchAll(/<loc>([^<]*)<\/loc>/g)].map(([, url]) => url);
for (const [path] of pages)
  expect(`/${path}`, listed.includes(`${SITE_URL}/${path}`), 'not in the sitemap');
for (const url of listed)
  expect(url, pages.has(url.slice(SITE_URL.length + 1)), 'in the sitemap, not built');
for (const { path } of Object.values(PAGES)) expect(`/${path}`, pages.has(path), 'not built');

const shell = readFileSync(join(DIST, 'index.csr.html'), 'utf8');
expect('index.csr.html', meta(shell, 'robots') === 'noindex', 'must be noindex');
expect('robots.txt', read('public/robots.txt').includes(`${SITE_URL}/sitemap.xml`), 'no sitemap');

if (problems.length) {
  console.error(problems.join('\n'));
  process.exit(1);
}
console.log(`${pages.size} public pages checked`);
