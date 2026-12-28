import { expect, test } from '@playwright/test';

import { data, signInWithTotp } from './support';

/** The link of a service places the person there; the administrator only validates. */
test('un lien de service place la personne dans son service', async ({ page, browser }) => {
  test.setTimeout(120_000);
  const d = data();
  const run = String(Date.now()).slice(-7);
  const unit = `Compta ${run}`;
  await signInWithTotp(page, d, d.staff.owner);
  await expect(page).toHaveURL(/\/app\//);

  await page.goto('/app/organisation');
  await page.getByRole('button', { name: 'Nouvelle unité' }).click();
  await page.getByLabel('Nom').fill(unit);
  await page.getByRole('button', { name: 'Créer', exact: true }).click();
  await page.getByRole('button', { name: `Inviter dans ${unit}` }).click();
  await page.getByRole('button', { name: 'Créer le lien' }).click();
  const link = await page.getByLabel("Lien d'invitation").inputValue();
  expect(new URL(link).pathname).toMatch(new RegExp(`^/rejoindre/${d.company_code}/[A-Z0-9]{8}$`));
  await page.screenshot({ path: test.info().outputPath('1-lien.png') });

  const context = await browser.newContext({ viewport: { width: 375, height: 812 } });
  const person = await context.newPage();
  await person.goto(new URL(link).pathname);
  await expect(person.getByText(`Votre service : ${unit}`)).toBeVisible();
  await person.screenshot({ path: test.info().outputPath('2-rejoindre.png') });
  const email = `awa${run}@example.ci`;
  await person.getByLabel('Nom', { exact: true }).fill(`Koné${run}`);
  await person.getByLabel('Prénoms').fill('Awa');
  await person.getByLabel(/E-mail/).fill(email);
  await person.getByRole('textbox', { name: /^Mot de passe/ }).fill('Ma-cle-de-pointage-2026');
  await person.getByRole('textbox', { name: 'Confirmation' }).fill('Ma-cle-de-pointage-2026');
  await person.getByRole('button', { name: 'Rejoindre' }).click();
  await expect(person.getByRole('heading', { name: 'Bienvenue Awa !' })).toBeVisible();
  await expect(person.getByText(`Votre service : ${unit}`)).toBeVisible();
  await person.screenshot({ path: test.info().outputPath('3-bienvenue.png') });

  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto('/app/organisation');
  await page.getByRole('button', { name: `Inviter dans ${unit}` }).scrollIntoViewIfNeeded();
  await page.screenshot({ path: test.info().outputPath('5-organigramme-mobile.png') });
  await page.getByRole('button', { name: `Inviter dans ${unit}` }).click();
  await expect(page.getByLabel("Lien d'invitation")).toHaveValue(link);
  await page.screenshot({ path: test.info().outputPath('6-lien-mobile.png') });
  await page.setViewportSize({ width: 1280, height: 720 });

  await page.goto('/app/adhesions');
  const row = page.getByRole('row', { name: new RegExp(email) });
  await expect(row).toContainText(unit);
  await row.getByRole('button', { name: 'Valider' }).click();
  await expect(page.locator('select[name=unit]').locator('option:checked')).toHaveText(unit);
  await page.getByRole('button', { name: "Valider l'adhésion" }).click();
  await expect(row).toBeHidden();

  await person.getByRole('link', { name: 'Se connecter' }).click();
  await person.getByRole('textbox', { name: /^Mot de passe/ }).fill('Ma-cle-de-pointage-2026');
  await person.getByRole('button', { name: 'Se connecter' }).click();
  await expect(person).toHaveURL(/\/agent/);
  await expect(person.getByText(`Votre service : ${unit}`)).toBeVisible();
  await person.screenshot({ path: test.info().outputPath('4-accueil.png') });
  await context.close();
});

test('les anciens liens d’adhésion ouvrent toujours la même page', async ({ page }) => {
  await page.goto(`/rejoindre?entreprise=${data().company_code}&code=INCONNU1`);
  await expect(page.getByRole('heading', { name: 'Code inutilisable' })).toBeVisible();
});
