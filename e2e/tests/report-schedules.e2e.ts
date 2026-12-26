import { expect, test } from '@playwright/test';

import { data, signInWithTotp } from './support';

/** EF-38: the administrator picks one, several or all the reports of an automatic e-mail. */
test('un envoi automatique porte un, plusieurs ou tous les rapports', async ({ page }) => {
  const d = data();
  await signInWithTotp(page, d, d.staff.owner);
  await expect(page).toHaveURL(/\/app\//);
  await page.goto('/app/rapports');

  const panel = page.locator('pq-schedules-panel');
  const recipient = `recette-${Date.now()}@example.test`;
  await panel.getByLabel('Éléments de paie').check();
  await expect(panel.locator('.summary')).toContainText('Ponctualité, Éléments de paie');
  await panel.getByLabel('Destinataires').fill(recipient);
  await panel.getByRole('button', { name: 'Programmer' }).click();

  const item = panel.locator('article').filter({ hasText: recipient });
  await expect(item.locator('strong')).toHaveText('Ponctualité, Éléments de paie');

  await item.getByRole('button', { name: 'Modifier' }).click();
  await expect(panel.getByLabel('Éléments de paie')).toBeChecked();
  await panel.getByLabel('Tous les rapports').check();
  await expect(panel.getByLabel('Pointages bruts')).toBeChecked();
  await panel.getByRole('button', { name: 'Enregistrer les modifications' }).click();
  await expect(item.locator('strong')).toHaveText('Tous les rapports');

  await item.getByRole('button', { name: 'Supprimer' }).click();
  await page
    .getByRole('alertdialog')
    .or(page.getByRole('dialog'))
    .getByRole('button', { name: 'Supprimer' })
    .click();
  await expect(item).toHaveCount(0);
});
