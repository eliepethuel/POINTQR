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
