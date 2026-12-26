import { expect, test } from '@playwright/test';

import { data, signInWithTotp } from './support';

/** The agents of the set-up assistant can wait: the step is skipped without adding anyone. */
test('l’étape des agents de la mise en place se passe', async ({ page }) => {
  const d = data();
  await signInWithTotp(page, d, d.staff.owner);
  await expect(page).toHaveURL(/\/app\//);
  await page.goto('/app/demarrage');
  await page.getByRole('button', { name: 'Continuer avec ce site' }).click();
  await page.getByRole('button', { name: 'Continuer avec cet horaire' }).click();
  await page.getByRole('button', { name: 'Continuer sans service' }).click();
  await expect(page.getByRole('heading', { name: 'Vos premiers agents' })).toBeVisible();
  await page.setViewportSize({ width: 375, height: 812 });
  await page.screenshot({ path: test.info().outputPath('agents.png') });
  await page.getByRole('button', { name: 'Passer cette étape' }).click();
  await expect(page.getByRole('heading', { name: 'La borne' })).toBeVisible();
});

/** Links received by e-mail end with a short code, without « ?jeton= ». */
test('un code de confirmation inconnu est refusé avec un message clair', async ({ page }) => {
  for (const path of ['/inscription/confirmer/', '/rejoindre/confirmer/', '/activation/E2ETEST/']) {
    await page.goto(path + 'codeinconnu12345');
    await expect(page.getByRole('heading', { name: 'Lien inutilisable' })).toBeVisible();
    await expect(page.getByRole('alert')).not.toContainText('incomplet');
  }
});
