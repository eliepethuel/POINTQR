import { expect, test } from '@playwright/test';

// A visitor must never face a logo or an empty screen with no explanation. The service worker
// would answer in place of the failures made here.
test.use({ serviceWorkers: 'block' });

const headline = 'Le pointage qui ne ment pas.';
/** A page of the application: the public ones arrive already written and have no splash screen. */
const app = '/connexion';
/** The development server builds the page at its first opening: longer than in production. */
const first = { timeout: 30_000 };

test('la page d’accueil s’affiche même si l’API ne répond pas', async ({ page }) => {
  await page.route('**/api/**', () => undefined);
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toContainText(headline, first);
  await expect(page.locator('#boot')).toHaveCount(0);
});

test('une page protégée finit par ouvrir la connexion si l’API ne répond pas', async ({ page }) => {
  await page.route('**/api/**', () => undefined);
  await page.goto('/app/tableau-de-bord');
  await expect(page.getByText('Connexion au serveur impossible.')).toBeVisible();
  await expect(page).toHaveURL(/\/connexion/);
});

test('un fichier principal perdu affiche un message et « Réessayer » relance', async ({ page }) => {
  await page.route(/\/main[^/]*\.js/, (route) => route.abort());
  await page.goto(app);
  await expect(page.getByRole('alert')).toContainText('PointQR n’a pas pu démarrer');
  await page.unrouteAll();
  await page.getByRole('button', { name: 'Réessayer' }).click();
  await expect(page.getByRole('button', { name: 'Se connecter' })).toBeVisible(first);
});

test('une page dont les fichiers manquent affiche un message et « Réessayer » relance', async ({
  page,
}) => {
  await page.route(/\/chunk-[^/]*\.js/, (route) => route.abort());
  await page.goto(app);
  // Development server: shared chunks are loaded by main.js itself, the first message answers.
  await expect(page.getByRole('alert')).toContainText(/n’a pas pu (se charger|démarrer)/, first);
  await page.unrouteAll();
  await page.getByRole('button', { name: 'Réessayer' }).click();
  await expect(page.getByRole('button', { name: 'Se connecter' })).toBeVisible(first);
});

test('un navigateur trop ancien reçoit une explication', async ({ page }) => {
  await page.addInitScript(() => {
    delete (Object as { hasOwn?: unknown }).hasOwn;
  });
  await page.goto(app);
  await expect(page.getByRole('alert')).toContainText('Votre navigateur est trop ancien');
});

test('un chargement très lent est expliqué, puis la page s’affiche', async ({ page }) => {
  await page.route(/\/main[^/]*\.js/, async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 17_000));
    await route.continue();
  });
  await page.goto(app, { waitUntil: 'commit' });
  await expect(page.getByRole('alert')).toContainText('plus long que prévu', { timeout: 17_000 });
  await expect(page.getByRole('button', { name: 'Se connecter' })).toBeVisible(first);
  await expect(page.locator('#boot')).toHaveCount(0);
});
