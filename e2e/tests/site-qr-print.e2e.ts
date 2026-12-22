import { expect, test } from '@playwright/test';

import { data, signInWithTotp } from './support';

/** EF-56: an administrator prints the site QR (mode D) and can replace the sheet. */
test('an administrator prints the site QR and generates a new sheet', async ({ page }) => {
  const d = data();
  await signInWithTotp(page, d, d.staff.owner);
  await expect(page).toHaveURL(/\/app\//);

  await page.goto('/app/sites');
  await page.getByRole('link', { name: 'QR à imprimer' }).first().click();

  await expect(page).toHaveURL(/\/impression\/site\//);
  const qr = page.getByRole('img', { name: /QR code de pointage du site/ });
  await expect(qr).toBeVisible();
  const before = await qr.locator('path').getAttribute('d');

  await page.getByRole('button', { name: 'Générer une nouvelle feuille' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Générer', exact: true }).click();
  await expect(page.getByText('Nouvelle feuille prête')).toBeVisible();
  await expect.poll(() => qr.locator('path').getAttribute('d')).not.toBe(before);
});
