import { type Page, expect, test } from '@playwright/test';

import { type E2EData, data, signInWithTotp } from './support';

/**
 * Every page of every role's menu opens without a JavaScript error, a server error or a
 * forbidden API call, and shows its title. Catches broken screens and wrong permissions.
 */
const PAGES: Record<string, { label: string; path: string }[]> = {};
const ALL = {
  dashboard: { label: 'Tableau de bord', path: '/app/tableau-de-bord' },
  checkins: { label: 'Pointages', path: '/app/pointages' },
  requests: { label: 'Demandes', path: '/app/demandes' },
  reports: { label: 'Rapports', path: '/app/rapports' },
  agents: { label: 'Agents', path: '/app/agents' },
  org: { label: 'Organigramme', path: '/app/organisation' },
  memberships: { label: 'Adhésions', path: '/app/adhesions' },
  sites: { label: 'Sites', path: '/app/sites' },
  schedules: { label: 'Horaires', path: '/app/horaires' },
  kiosks: { label: 'Bornes', path: '/app/bornes' },
  devices: { label: 'Téléphones', path: '/app/telephones' },
  users: { label: 'Utilisateurs', path: '/app/utilisateurs' },
  subscription: { label: 'Abonnement', path: '/app/abonnement' },
  settings: { label: 'Paramètres', path: '/app/parametres' },
  guides: { label: 'Guides', path: '/app/guides' },
  help: { label: 'Aide', path: '/app/aide' },
  assistance: { label: 'Assistance PointQR', path: '/app/assistance' },
};
// ADR-0016: the main and the secondary administrators see the whole company.
PAGES['owner'] = Object.values(ALL);
PAGES['admin'] = Object.values(ALL);

function watch(page: Page): string[] {
  const problems: string[] = [];
  page.on('pageerror', (e) => problems.push(`JS: ${e.message}`));
  page.on('response', (r) => {
    const url = r.url();
    if (!url.includes('/api/')) return;
    if (url.includes('/auth/refresh/') && r.status() === 401) return; // no session yet
    if (r.status() >= 500 || r.status() === 403 || r.status() === 404) {
      problems.push(
        `HTTP ${r.status()} ${r.request().method()} ${url.replace(/^https?:\/\/[^/]+/, '')}`,
      );
    }
  });
  return problems;
}

for (const role of Object.keys(PAGES)) {
  test(`chaque page du menu « ${role} » s'ouvre sans erreur`, async ({ browser }) => {
    test.setTimeout(150_000);
    const d: E2EData = data();
    const context = await browser.newContext({ viewport: { width: 1366, height: 900 } });
    const page = await context.newPage();
    const problems = watch(page);
    const username = d.staff[role as keyof E2EData['staff']];
    await signInWithTotp(page, d, username); // MFA for every administrator
    await expect(page).toHaveURL(/\/app\//);

    const nav = page.locator('aside[aria-label="Navigation principale"]');
    const links = (await nav.getByRole('link').allInnerTexts())
      .map((t) => t.split('\n')[0]!.trim()) // without the badge of new items
      .filter((t) => t && t !== 'PointQR'); // the logo links home
    expect(links.sort()).toEqual(PAGES[role]!.map((p) => p.label).sort());

    for (const target of PAGES[role]!) {
      await nav.locator(`a.nav-item[href="${target.path}"]`).click();
      await expect(page).toHaveURL(new RegExp(target.path));
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      await page.waitForLoadState('networkidle');
    }
    // An unknown address inside the space: the message, with the menu still there.
    await page.goto('/app/page-inconnue');
    await expect(page.getByRole('heading', { name: 'Cette page n’existe pas' })).toBeVisible();
    await expect(nav).toBeVisible();
    await page.getByRole('link', { name: 'Retour à mon espace' }).click();
    await expect(page).toHaveURL(/tableau-de-bord/);
    expect(problems, problems.join('\n')).toEqual([]);
    await context.close();
  });
}
