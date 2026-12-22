import { expect, test } from '@playwright/test';

test('le site vitrine se charge et mène à la connexion', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toContainText(
    'Le pointage qui ne ment pas.',
  );
  await expect(page.getByRole('heading', { name: /tarifs/i })).toBeVisible();
  await page.getByRole('banner').getByRole('link', { name: 'Connexion' }).click();
  await expect(page).toHaveURL(/\/connexion/);
  await expect(page.getByRole('button', { name: 'Se connecter' })).toBeVisible();
});

test('le site vitrine mène à la création d’un compte', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('banner').getByRole('link', { name: 'Créer un compte' }).click();
  await expect(page).toHaveURL(/\/inscription/);
  await expect(page.getByRole('heading', { name: 'Créer mon entreprise' })).toBeVisible();
});

test('un mauvais mot de passe est refusé avec un message clair', async ({ page }) => {
  await page.goto('/connexion');
  await page.getByLabel('Code entreprise').fill('E2ETEST');
  await page.getByLabel('Identifiant').fill('inconnu');
  await page.getByRole('textbox', { name: 'Mot de passe' }).fill('mauvais-mot-de-passe');
  await page.getByRole('button', { name: 'Se connecter' }).click();
  await expect(page.getByRole('alert')).toBeVisible();
  await expect(page).toHaveURL(/\/connexion/);
});

test('le mot de passe oublié répond sans révéler si le compte existe', async ({ page }) => {
  await page.goto('/connexion');
  await page.getByRole('link', { name: 'Mot de passe oublié ?' }).click();
  await expect(page).toHaveURL(/\/mot-de-passe-oublie/);
  await page.getByLabel('Code entreprise').fill('E2ETEST');
  await page.getByLabel('Identifiant ou e-mail').fill('personne-inconnue');
  await page.getByRole('button', { name: 'Recevoir un lien' }).click();
  await expect(page.getByRole('status')).toContainText('Si un compte correspond');
});

test('la journée de l’accueil avance avec le défilement', async ({ page }) => {
  await page.goto('/');
  const story = page.locator('pq-day-story');
  const clock = story.locator('.clock');
  const scrollTo = (share: number) =>
    story.evaluate((el, k) => {
      const box = el.getBoundingClientRect();
      const top = box.top + scrollY + (box.height - innerHeight) * k;
      window.scrollTo({ top, behavior: 'instant' });
    }, share);
  await scrollTo(0);
  await expect(clock).toHaveText('07:00');
  await scrollTo(0.62);
  await expect(clock).toHaveText('09:00');
  await expect(story.locator('[data-state="absent"]')).toHaveCount(4);
  await scrollTo(1);
  await expect(clock).toHaveText('17:30');
});

test('l’animation de l’accueil peut être mise en pause', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Mettre l’animation en pause' }).click();
  await expect(page.getByRole('button', { name: 'Reprendre l’animation' })).toBeVisible();
});

test('sans animation, la journée se lit comme une section ordinaire', async ({ browser }) => {
  const context = await browser.newContext({ reducedMotion: 'reduce' });
  const page = await context.newPage();
  await page.goto('/');
  await expect(page.locator('pq-day-story .clock')).toHaveText('09:00');
  await expect(page.getByText('Les départs sont enregistrés à leur tour')).toBeVisible();
  await expect(page.getByRole('button', { name: /animation/ })).toHaveCount(0);
  await context.close();
});

test('la barre du site tient sur une ligne sur le plus petit téléphone', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto('/');
  const bar = await page.getByRole('banner').boundingBox();
  expect(bar!.height).toBeLessThan(70);
});

test('une adresse inconnue affiche la page 404 et ramène à l’accueil', async ({ page }) => {
  await page.goto('/une-page/qui-n-existe-pas');
  await expect(page.getByRole('heading', { name: 'Cette page n’existe pas' })).toBeVisible();
  await expect(page).toHaveURL(/qui-n-existe-pas/); // the address stays, to be corrected
  await page.getByRole('link', { name: 'Retour à l’accueil' }).click();
  await expect(page).toHaveURL(/\/$/);
});

test('l’objet de l’inscription est à moitié construit à la première étape', async ({ page }) => {
  await page.goto('/inscription');
  const blocks = page.locator('aside pq-solid .block');
  await expect(blocks).toHaveCount(5);
  await expect(page.locator('aside pq-solid')).toHaveAttribute('aria-hidden', 'true');
});

test('sans animation, les objets 3D sont posés tout de suite', async ({ browser }) => {
  const context = await browser.newContext({ reducedMotion: 'reduce' });
  const page = await context.newPage();
  await page.goto('/connexion');
  const block = page.locator('aside pq-solid .block').first();
  await expect(block).toBeAttached();
  expect(await block.evaluate((el) => getComputedStyle(el).animationName)).toBe('none');
  await context.close();
});
