import { test, expect } from './fixtures';
const { app } = require('../../server/grant');

// Bandeau « Premium offert » : un appui ouvre « Partager mon lien », avec le
// lien personnel du groupe et les réseaux sociaux.
test('bandeau de parrainage : partage du lien sur les réseaux sociaux', async ({ browser, login, postAs }) => {
  test.setTimeout(120_000);
  const db = app().database();
  const handles: Record<string, string> = {};
  for (const who of ['seller', 'basic'] as const) handles[who] = (await (await postAs(who, 'asrar-chat', { action: 'me' })).json()).profile.handle;
  const { id: cid } = await (await postAs('seller', 'asrar-chat', { action: 'conv.create', type: 'group', title: 'Cercle à partager', visibility: 'public' })).json();
  expect((await postAs('basic', 'asrar-chat', { action: 'conv.join', cid })).ok()).toBe(true);
  const { conv } = await (await postAs('seller', 'asrar-chat', { action: 'conv.get', cid })).json();
  await db.ref(`ac_invites/${cid}/fixture-basic`).remove();

  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  const page = await context.newPage();
  await login('basic', page);
  await page.goto('/asrar-chat');
  const banner = page.getByRole('complementary', { name: 'Premium offert' });
  await banner.getByRole('button', { name: /Partager mon lien/ }).click();
  const sheet = page.getByRole('dialog', { name: 'Partager mon lien' });
  await expect(sheet.getByRole('region', { name: 'Récompense de parrainage' })).toBeVisible();
  // Plusieurs groupes (selon les scénarios déjà joués) : choix du groupe ;
  // le lien porte le pseudonyme du parrain.
  const radio = sheet.getByRole('radio', { name: /Cercle à partager/ });
  if (await radio.count()) await radio.check({ force: true });
  const url = `/asrar-chat?join=${conv.inviteCode}&par=${handles.basic}`;
  await expect(sheet.locator('.ac-refshare-url')).toContainText(url);
  const nets = sheet.getByRole('group', { name: 'Partager sur les réseaux sociaux' });
  const wa = nets.getByRole('link', { name: 'WhatsApp' });
  expect(decodeURIComponent((await wa.getAttribute('href'))!)).toContain(url);
  expect(await nets.getByRole('link', { name: 'Facebook' }).getAttribute('href')).toMatch(/^https:\/\/www\.facebook\.com\/sharer\/sharer\.php\?u=/);
  expect(await nets.getByRole('link', { name: 'Telegram' }).getAttribute('href')).toMatch(/^https:\/\/t\.me\/share\/url\?url=/);
  expect(await nets.getByRole('link', { name: 'X (Twitter)' }).getAttribute('href')).toMatch(/^https:\/\/twitter\.com\/intent\/tweet\?/);
  await page.screenshot({ path: '/tmp/claude-0/s/882462427185/scratchpad/chat-partage-lien.png' });
  // Copier : lien dans le presse-papiers, partage compté.
  await sheet.getByRole('button', { name: 'Copier' }).click();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toContain(url);
  await expect.poll(async () => (await db.ref(`ac_invites/${cid}/fixture-basic/shares`).once('value')).val()).toBe(1);
  // Un réseau social : ouvert dans un nouvel onglet, partage compté aussi.
  const popup = context.waitForEvent('page');
  await wa.click();
  await (await popup).close();
  await expect.poll(async () => (await db.ref(`ac_invites/${cid}/fixture-basic/shares`).once('value')).val()).toBe(2);
  await context.close();
});
