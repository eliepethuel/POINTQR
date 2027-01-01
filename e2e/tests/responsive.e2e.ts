import { type Browser, type Page, expect, test } from '@playwright/test';

import { data, phone, signIn, signInWithTotp } from './support';

/**
 * Every screen, from the smallest phone to the large monitor, upright and on its side: nothing
 * may push the page sideways, and nothing may stick out of the window unless it scrolls in its
 * own frame. A failure names the page, the size and the element.
 */
const SIZES: readonly (readonly [number, number])[] = [
  [320, 568],
  [360, 800],
  [375, 812],
  [390, 844],
  [430, 932],
  [768, 1024],
  [1024, 768],
  [1280, 720],
  [1440, 900],
  [1920, 1080],
  // The same phones held sideways.
  [568, 320],
  [800, 360],
  [812, 375],
  [844, 390],
  [932, 430],
];

const PUBLIC = [
  '/',
  '/connexion',
  '/mot-de-passe-oublie',
  '/activation',
  '/inscription',
  '/rejoindre',
  '/contact',
  '/logiciel-de-pointage',
  '/pointage-qr-code',
  '/gestion-des-presences',
  '/fonctionnalites',
  '/tarifs',
  '/entreprises',
  '/etablissements-scolaires',
  '/a-propos',
  '/blog',
  '/blog/comment-fonctionne-pointage-qr-code',
  '/installer',
  '/cgu',
  '/traitement-des-donnees',
  '/confidentialite',
  '/kiosk',
  '/page-inconnue',
];
const COMPANY = [
  'tableau-de-bord',
  'pointages',
  'demandes',
  'rapports',
  'agents',
  'agents/import',
  'organisation',
  'adhesions',
  'sites',
  'horaires',
  'bornes',
  'telephones',
  'utilisateurs',
  'abonnement',
  'parametres',
  'guides',
  'aide',
  'assistance',
  'demarrage',
].map((path) => `/app/${path}`);

/** What sticks out of the window at the current size (empty: all good). */
function outside(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const width = document.documentElement.clientWidth;
    const found: string[] = [];
    const slide = document.documentElement.scrollWidth - width;
    if (slide > 1) found.push(`the page slides sideways by ${slide}px`);
    const scrolls = (el: Element): boolean => {
      for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
        if (/auto|scroll|hidden|clip/.test(getComputedStyle(p).overflowX)) return true;
      }
      return false;
    };
    for (const el of document.querySelectorAll('body *')) {
      const box = el.getBoundingClientRect();
      if (!box.width || !box.height || (box.right <= width + 1 && box.left >= -1)) continue;
      const style = getComputedStyle(el);
      // Closed side menu, skip link, decorations and honeypot fields live outside on purpose.
      if (style.visibility === 'hidden' || style.pointerEvents === 'none') continue;
      if (el.closest('.sidebar, .skip, .trap, [aria-hidden="true"]') || scrolls(el)) continue;
      found.push(
        `<${el.tagName.toLowerCase()} class="${el.getAttribute('class') ?? ''}"> from ` +
          `${Math.round(box.left)} to ${Math.round(box.right)} (window ${width})`,
      );
    }
    return found.slice(0, 3);
  });
}

async function checkSizes(page: Page, name: string, problems: string[]): Promise<void> {
  for (const [width, height] of SIZES) {
    await page.setViewportSize({ width, height });
    // Two frames: the layout, then whatever measures itself (charts, map, QR).
    await page.evaluate(
      () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))),
    );
    // A chart or a drawer may still be settling: only what stays outside is a defect.
    let found = await outside(page);
    if (found.length) {
      await page.waitForTimeout(400);
      found = await outside(page);
    }
    problems.push(...found.map((what) => `${name} at ${width}×${height}: ${what}`));
  }
}

async function open(page: Page, path: string): Promise<void> {
  await page.goto(path);
  await expect(page.locator('h1').first()).toBeVisible();
  await page.waitForLoadState('networkidle');
}

async function quietPage(browser: Browser): Promise<Page> {
  const context = await browser.newContext({ reducedMotion: 'reduce' });
  return context.newPage();
}

test('les pages publiques tiennent sur tous les écrans', async ({ browser }) => {
  test.setTimeout(180_000);
  const page = await quietPage(browser);
  const problems: string[] = [];
  for (const path of PUBLIC) {
    await open(page, path);
    await checkSizes(page, path, problems);
  }
  expect(problems, problems.join('\n')).toEqual([]);
  await page.context().close();
});

test("les pages de l'entreprise tiennent sur tous les écrans", async ({ browser }) => {
  test.setTimeout(240_000);
  const d = data();
  const page = await quietPage(browser);
  const problems: string[] = [];
  await signInWithTotp(page, d, d.staff.owner);
  await expect(page).toHaveURL(/\/app\//);
  for (const path of COMPANY) {
    await open(page, path);
    await checkSizes(page, path, problems);
  }
  expect(problems, problems.join('\n')).toEqual([]);
  await page.context().close();
});

test("l'application de pointage tient sur tous les écrans", async ({ browser }) => {
  test.setTimeout(120_000);
  const d = data();
  const { context, page } = await phone(browser, d);
  const problems: string[] = [];
  // The third agent is not used by the check-in scenario: its phone can be bound here.
  await signIn(page, d, d.agents[2]!.username);
  await page.getByRole('button', { name: 'Activer ce téléphone' }).click();
  for (const tab of ['Pointer', 'Mon QR', 'Historique', 'Aide', 'Paramètres']) {
    await page.getByRole('button', { name: tab, exact: true }).click();
    await page.waitForLoadState('networkidle');
    await checkSizes(page, `/agent « ${tab} »`, problems);
  }
  expect(problems, problems.join('\n')).toEqual([]);
  await context.close();
});
