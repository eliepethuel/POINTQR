// Writes the two header files of nginx from security-headers.conf, the built pages and the
// configuration: node nginx/security-headers.mjs <built folder> <output folder>
//   security-headers.conf  the application: nothing but this site
//   public-headers.conf    the public pages: Google Analytics too, when it is configured
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const [, , pages, out] = process.argv;
const local = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');

const hashes = new Set();
for (const file of readdirSync(pages, { recursive: true }).filter((f) => f.endsWith('.html'))) {
  const html = readFileSync(join(pages, file), 'utf8');
  for (const [, attributes, body] of html.matchAll(/<script([^>]*)>([\s\S]*?)<\/script>/g)) {
    // Data blocks (JSON-LD, hydration state) are never executed: the CSP does not apply to them.
    if (/\bsrc=|type="application\/(?:ld\+)?json"/.test(attributes)) continue;
    hashes.add(`'sha256-${createHash('sha256').update(body, 'utf8').digest('base64')}'`);
  }
}
if (!hashes.size) throw new Error(`No inline script found in ${pages}`);

const id = local('../src/app/core/analytics/config.ts').match(/MEASUREMENT_ID = '(.*)'/)?.[1];
if (id === undefined) throw new Error('MEASUREMENT_ID not found');
if (id && !/^G-[A-Z0-9]+$/.test(id)) throw new Error(`MEASUREMENT_ID « ${id} » is not a GA4 ID`);

const strict = local('security-headers.conf').replaceAll(
  '__SCRIPT_HASHES__',
  [...hashes].join(' '),
);
const google =
  ' https://*.google-analytics.com https://*.analytics.google.com https://*.googletagmanager.com';
const open = strict
  .replace(/(script-src [^;]*)/, '$1 https://*.googletagmanager.com')
  .replace(/(img-src [^;]*)/, `$1${google}`)
  .replace(/(connect-src [^;]*)/, `$1${google}`);
mkdirSync(out, { recursive: true });
writeFileSync(join(out, 'security-headers.conf'), strict);
writeFileSync(join(out, 'public-headers.conf'), id ? open : strict);
