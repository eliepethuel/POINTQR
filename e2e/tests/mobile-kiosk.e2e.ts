import { expect, test } from '@playwright/test';

import { data, signInWithTotp } from './support';

/**
 * EF-55: an administrator turns their own device into a kiosk from the back-office, without any
 * pairing code to type, then goes back to the back-office and reopens it.
 */
test('an administrator uses their own device as a kiosk', async ({ page }) => {
  const d = data();
  await signInWithTotp(page, d, d.staff.owner);
  await expect(page).toHaveURL(/\/app\//);

  await page.goto('/app/bornes');
  await page.getByRole('button', { name: 'Utiliser cet appareil' }).click();
  await page.getByRole('button', { name: 'Transformer cet appareil en borne' }).click();

  await expect(page).toHaveURL(/\/kiosk$/);
  await expect(page.getByText("Scannez ce code avec l'application PointQR")).toBeVisible();
  await expect(page.getByRole('img', { name: /QR code de pointage/ })).toBeVisible();

  await page.getByRole('button', { name: "Retour à l'administration" }).click();
  await expect(page).toHaveURL(/\/app\/bornes$/);
  await expect(page.getByText('Borne mobile').first()).toBeVisible();
  await page.getByRole('link', { name: /Ouvrir la borne/ }).click();
  await expect(page.getByText("Scannez ce code avec l'application PointQR")).toBeVisible();

  await page.getByRole('button', { name: 'Arrêter la borne ici' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Arrêter la borne' }).click();
  await expect(page).toHaveURL(/\/app\/bornes$/);
  await expect(page.getByRole('button', { name: 'Utiliser cet appareil' })).toBeVisible();
});
