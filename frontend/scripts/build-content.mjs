// Articles of the blog and sitemap: npm run content (rules of writing: content/blog/README.md)
// Writes src/app/site/blog/generated/ and public/sitemap.xml, both committed; CI checks them.
import { mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { Marked } from 'marked';

import { SITE_URL, urlOf } from '../src/app/core/seo/seo.ts';
import { SHOTS } from '../src/app/site/page-content.ts';
import { PAGES } from '../src/app/site/pages.ts';

const SOURCE = new URL('../content/blog/', import.meta.url);
const OUT = new URL('../src/app/site/blog/generated/', import.meta.url);
const SITEMAP = new URL('../public/sitemap.xml', import.meta.url);
const FIELDS = ['title', 'seoTitle', 'description', 'excerpt', 'published', 'updated'];
const WORDS_PER_MINUTE = 200;
const HEADER = '/** Written by `npm run content`: do not edit by hand. */\n';

const slugs = readdirSync(SOURCE)
  .filter((f) => f.endsWith('.md') && f !== 'README.md')
  .map((f) => f.slice(0, -3));
const known = new Set([
  ...Object.values(PAGES).map((p) => `/${p.path}`),
  ...slugs.map((s) => `/blog/${s}`),
]);
const shotKeys = new Map(Object.entries(SHOTS).map(([key, shot]) => [shot.name, key]));

const escape = (text) =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const idOf = (text) =>
  text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

function read(slug) {
  const fail = (why) => {
    throw new Error(`content/blog/${slug}.md: ${why}`);
  };
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug)) fail('the file name must be a clean address');
  const raw = readFileSync(new URL(`${slug}.md`, SOURCE), 'utf8').replace(/\r\n/g, '\n');
  const [, head, body] = raw.match(/^---\n([\s\S]*?)\n---\n([\s\S]*)$/) ?? fail('no front matter');
  const meta = Object.fromEntries(
    head.split('\n').map((line) => {
      const at = line.indexOf(': ');
      return [line.slice(0, at), line.slice(at + 2).trim()];
    }),
  );
  for (const field of FIELDS) if (!meta[field]) fail(`« ${field} » is missing`);
  if (meta.seoTitle.length > 60) fail(`seoTitle: ${meta.seoTitle.length} characters, 60 at most`);
  if (meta.description.length > 160)
    fail(`description: ${meta.description.length} characters, 160 at most`);
  for (const field of ['published', 'updated'])
    if (!/^\d{4}-\d{2}-\d{2}$/.test(meta[field])) fail(`${field}: YYYY-MM-DD`);

  const toc = [];
  const links = new Set();
  const marked = new Marked({
    renderer: {
      heading({ tokens, depth, text }) {
        if (depth === 1) fail('no « # » in the text: the title is the H1');
        const id = idOf(text);
        if (depth === 2) toc.push({ id, title: text });
        return `<h${depth} id="${id}">${this.parser.parseInline(tokens)}</h${depth}>\n`;
      },
      link({ href, tokens }) {
        const label = this.parser.parseInline(tokens);
        if (href.startsWith('/')) {
          if (!known.has(href)) fail(`unknown page ${href}`);
          links.add(href);
          return `<a href="${href}">${label}</a>`;
        }
        if (!href.startsWith('https://')) fail(`link refused: ${href}`);
        return `<a href="${escape(href)}" target="_blank" rel="noopener">${label}</a>`;
      },
      image({ href }) {
        const key = shotKeys.get(href.replace(/^shot:/, ''));
        if (!key) fail(`unknown screen ${href}`);
        return `<!--shot:${key}-->`;
      },
      html({ text }) {
        return fail(`no HTML in an article: ${text}`);
      },
    },
  });
  const html = marked
    .parse(body)
    .replace(
      /<table>/g,
      '<div class="table-scroll" tabindex="0" role="region" aria-label="Tableau"><table>',
    )
    .replace(/<\/table>/g, '</table></div>')
    .replace(/<tr>\n<td>(.*?)<\/td>/g, '<tr>\n<th scope="row">$1</th>')
    .replace(/<p>(<!--shot:\w+-->)<\/p>/g, '$1');
  if (links.size < 2) fail('at least two links to pages of the site');
  const parts = html
    .split(/<!--shot:(\w+)-->/)
    .map((part, i) => (i % 2 ? { shot: part } : { html: part.trim() }))
    .filter((part) => part.shot || part.html);
  const words = body.split(/\s+/).filter((w) => /[\p{L}\d]/u.test(w)).length;
  return { slug, meta, toc, parts, minutes: Math.max(1, Math.round(words / WORDS_PER_MINUTE)) };
}

const articles = slugs
  .map(read)
  .sort((a, b) => b.meta.published.localeCompare(a.meta.published) || a.slug.localeCompare(b.slug));

const text = (value) => JSON.stringify(value);

rmSync(OUT, { recursive: true, force: true });
mkdirSync(OUT, { recursive: true });
for (const { slug, toc, parts } of articles) {
  const usesShots = parts.some((p) => p.shot);
  const body = parts
    .map((p) => (p.shot ? `{ shot: SHOTS.${p.shot} }` : `{ html: ${text(p.html)} }`))
    .join(',\n    ');
  writeFileSync(
    new URL(`${slug}.ts`, OUT),
    `import type { ArticleBody } from '../article';
${usesShots ? "import { SHOTS } from '../../page-content';\n" : ''}
${HEADER}export const BODY: ArticleBody = {
  toc: ${text(toc)},
  parts: [
    ${body},
  ],
};
`,
  );
}
writeFileSync(
  new URL('index.ts', OUT),
  `import type { Article } from '../article';

${HEADER}export const ARTICLES: readonly Article[] = [
${articles
  .map(
    ({ slug, meta, minutes }) => `  {
    slug: ${text(slug)},
    excerpt: ${text(meta.excerpt)},
    minutes: ${minutes},
    seo: {
      path: ${text(`blog/${slug}`)},
      label: ${text(meta.title)},
      title: ${text(meta.seoTitle)},
      description: ${text(meta.description)},
      published: ${text(meta.published)},
      updated: ${text(meta.updated)},
      image: ${text(`/og/${slug}.png`)},
    },
    load: () => import('./${slug}').then((m) => m.BODY),
  },`,
  )
  .join('\n')}
];
`,
);

const newest = articles
  .map((a) => a.meta.updated)
  .sort()
  .at(-1);
const urls = [
  ...Object.values(PAGES).map((p) => [
    p.path,
    p.path === 'blog' && newest > p.updated ? newest : p.updated,
  ]),
  ...articles.map((a) => [`blog/${a.slug}`, a.meta.updated]),
];
writeFileSync(
  SITEMAP,
  `<?xml version="1.0" encoding="UTF-8"?>
<!-- Written by npm run content, from src/app/site/pages.ts and content/blog. -->
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.map(([path, date]) => `  <url><loc>${urlOf(path)}</loc><lastmod>${date}</lastmod></url>`).join('\n')}
</urlset>
`,
);
console.log(`${articles.length} articles, ${urls.length} addresses in the sitemap of ${SITE_URL}`);
