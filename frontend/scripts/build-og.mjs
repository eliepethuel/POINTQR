// Images of the shared links (1200 × 630), the brand's and one per article: npm run content:og
// Needs Chrome or Chromium; CHROME gives its path when it is not in the usual place.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const OUT = join(ROOT, 'public/og');
const CHROME = [
  process.env.CHROME,
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
].find((path) => path && existsSync(path));
if (!CHROME) throw new Error('Chrome not found: set CHROME');

const font = pathToFileURL(
  join(
    ROOT,
    'node_modules/@fontsource-variable/space-grotesk/files/space-grotesk-latin-wght-normal.woff2',
  ),
);
const mark = readFileSync(join(ROOT, 'public/icons/mark.svg'), 'utf8');
const index = readFileSync(join(ROOT, 'src/app/site/blog/generated/index.ts'), 'utf8');
const articles = [...index.matchAll(/slug: '([^']+)'[\s\S]*?label:\s*'([^']+)'/g)].map(
  ([, slug, title]) => ({ name: slug, kicker: 'Le blog PointQR', title }),
);
const cards = [
  {
    name: 'pointqr',
    kicker: 'Logiciel de pointage · Abidjan',
    title: 'Le pointage du personnel par QR code',
  },
  ...articles,
];

const html = ({ kicker, title }) => `<!doctype html><meta charset="utf-8"><style>
@font-face { font-family: Display; src: url('${font}'); font-weight: 300 700; }
* { box-sizing: border-box; margin: 0; }
body { width: 1200px; height: 630px; padding: 72px 80px; background: #0e0f1a; color: #f4f4fb;
  font-family: Display; display: grid; grid-template-rows: auto 1fr auto; overflow: hidden; }
.brand { display: flex; align-items: center; gap: 20px; font-size: 44px; font-weight: 700; letter-spacing: -0.03em; }
.brand svg { width: 64px; height: 64px; }
.brand span { color: #d4ff3a; }
h1 { align-self: center; max-width: 1000px; font-size: ${title.length > 50 ? 68 : 84}px; line-height: 1.08;
  font-weight: 700; letter-spacing: -0.035em; text-wrap: balance; }
p { display: flex; justify-content: space-between; font-size: 30px; color: #b9bad0; }
</style><div class="brand">${mark}<div>Point<span>QR</span></div></div><h1>${title}</h1><p><span>${kicker}</span><span>pointqr.tech</span></p>`;

mkdirSync(OUT, { recursive: true });
const work = mkdtempSync(join(tmpdir(), 'pointqr-og-'));
try {
  for (const card of cards) {
    const page = join(work, 'card.html');
    writeFileSync(page, html(card));
    execFileSync(
      CHROME,
      [
        '--headless=new',
        '--disable-gpu',
        '--hide-scrollbars',
        '--allow-file-access-from-files',
        '--force-device-scale-factor=1',
        '--window-size=1200,630',
        `--user-data-dir=${join(work, 'profile')}`,
        `--screenshot=${join(OUT, `${card.name}.png`)}`,
        pathToFileURL(page).href,
      ],
      { stdio: 'ignore' },
    );
    console.log(`public/og/${card.name}.png`);
  }
} finally {
  rmSync(work, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
}
