import { test, expect } from './fixtures';
const { app } = require('../../server/grant');

// Fenêtre « Partagez ASRAR PRO » : à l'ouverture de l'app, « Plus tard »
// après 10 s, liens des réseaux sociaux avec le lien de parrainage ; plus
// jamais une fois l'objectif de 100 filleuls atteint.
test('fenêtre de parrainage : compte à rebours, réseaux sociaux, objectif atteint', async ({ page, login, postAs }) => {
  test.setTimeout(120_000);
  const db = app().database();
  await db.ref('referrals/fixture-sharer').update({ invited: 37 });
  const me = await (await postAs('sharer', 'referral', { action: 'me' })).json();
  expect(me).toMatchObject({ nudge: true, goal: 100, invited: 37 });
  // L'administration et les comptes à 100 filleuls ne la voient pas.
  expect((await (await postAs('admin', 'referral', { action: 'me' })).json()).nudge).toBe(false);
  expect((await (await postAs('basic', 'referral', { action: 'me' })).json()).nudge).toBe(false);

  await page.setViewportSize({ width: 390, height: 844 });
  await login('sharer');
  await page.goto('/menu');
  const sheet = page.getByRole('alertdialog', { name: 'Partagez ASRAR PRO' });
  await expect(sheet).toBeVisible({ timeout: 20_000 });
  await expect(sheet.getByRole('progressbar', { name: 'Personnes invitées' })).toHaveAttribute('aria-valuenow', '37');
  await expect(sheet).toContainText('37 / 100');
  const later = sheet.getByRole('button', { name: /Plus tard/ });
  await expect(later).toBeDisabled();
  await expect(later).toHaveText(/Plus tard \(\d+\)/);
  const nets = sheet.getByRole('group', { name: 'Partager sur les réseaux sociaux' });
  expect(decodeURIComponent((await nets.getByRole('link', { name: 'WhatsApp' }).getAttribute('href'))!)).toContain(me.link);
  expect(await nets.getByRole('link', { name: 'Facebook' }).getAttribute('href')).toContain(encodeURIComponent(me.link));
  await expect(nets.getByRole('link')).toHaveCount(4);
  await page.screenshot({ path: '/tmp/claude-0/s/882462427185/scratchpad/parrainage-fenetre.png' });
  // Retour / Échap pendant le compte à rebours : la fenêtre reste.
  await page.keyboard.press('Escape');
  await expect(sheet).toBeVisible();
  // Après 10 s : « Plus tard » ferme la fenêtre.
  await expect(later).toBeEnabled({ timeout: 12_000 });
  await expect(later).toHaveText('Plus tard');
  await later.click();
  await expect(sheet).toHaveCount(0);

  // Objectif atteint : plus de fenêtre à l'ouverture suivante.
  await db.ref('referrals/fixture-sharer').update({ invited: 100 });
  await page.reload();
  await page.waitForTimeout(10_000);
  await expect(page.getByRole('alertdialog', { name: 'Partagez ASRAR PRO' })).toHaveCount(0);
  await db.ref('referrals/fixture-sharer').update({ invited: 0 });
});
