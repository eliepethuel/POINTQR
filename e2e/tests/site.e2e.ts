import { expect, test } from '@playwright/test';

// Public pages: readable without JavaScript, then alive, and never confused with the application.

test('une page du site se lit sans JavaScript', async ({ browser }) => {
  const context = await browser.newContext({ javaScriptEnabled: false });
  const page = await context.newPage();
  await page.goto('/tarifs');
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Un prix fixe');
  await expect(page.getByText('FCFA').first()).toBeVisible();
  await context.close();
});

test('chaque page a son titre, son adresse canonique et ses données structurées', async ({
  request,
}) => {
  for (const path of ['/', '/logiciel-de-pointage', '/blog/suivi-presences-temps-reel']) {
    const html = await (await request.get(path)).text();
    expect(html).toContain(`<link rel="canonical" href="https://pointqr.tech${path}"`);
    expect(html).toContain('application/ld+json');
    expect(html).toContain('name="robots" content="index');
  }
});

test('la connexion reste hors des moteurs de recherche', async ({ page }) => {
  await page.goto('/connexion');
  const robots = page.locator('meta[name="robots"]');
  await expect(robots).toHaveAttribute('content', 'noindex');
  await expect(page.locator('link[rel="canonical"]')).toHaveCount(0);
  // From one world to the other without reloading: the head follows.
  await page.goto('/tarifs');
  await page.getByRole('contentinfo').getByRole('link', { name: 'Connexion' }).click();
  await expect(page).toHaveURL(/\/connexion/);
  await expect(robots).toHaveAttribute('content', 'noindex');
  await expect(page.locator('#pq-schema')).toHaveCount(0);
});

test('un article mène à une page du site sans recharger', async ({ page }) => {
  await page.goto('/blog');
  await page.getByRole('link', { name: 'Comment fonctionne le pointage par QR code ?' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Comment fonctionne');
  await page.evaluate(() => ((window as { kept?: boolean }).kept = true));
  await page.getByRole('article').getByRole('link', { name: 'installer l’application' }).click();
  await expect(page).toHaveURL(/\/installer$/);
  expect(await page.evaluate(() => (window as { kept?: boolean }).kept)).toBe(true);
});

test('le sommaire d’un article mène à sa partie', async ({ page }) => {
  await page.goto('/blog/comment-fonctionne-pointage-qr-code');
  await page.getByRole('link', { name: 'Et sans Internet ?' }).click();
  await expect(page).toHaveURL(/#et-sans-internet$/);
  await expect(page.getByRole('heading', { name: 'Et sans Internet ?' })).toBeInViewport();
});

test('un article inconnu affiche la page introuvable', async ({ page }) => {
  await page.goto('/blog/cet-article-n-existe-pas');
  await expect(page.getByRole('heading', { name: 'Cette page n’existe pas' })).toBeVisible();
});
