import { test, expect } from './fixtures';
const { app } = require('../../server/grant');

// Présence, comme WhatsApp : « en ligne » ou la dernière fois en ligne, dans
// la liste des discussions privées, la liste des groupes et leurs membres.
test('présence dans la liste des discussions et des membres', async ({ browser, login, postAs }) => {
  const db = app().database();
  for (const r of ['seller', 'basic', 'premium', 'free']) await postAs(r, 'asrar-chat', { action: 'me' });
  const dmWith = async (uid: string, text: string) => {
    const { id } = await (await postAs('seller', 'asrar-chat', { action: 'conv.dm', uid })).json();
    await postAs('seller', 'asrar-chat', { action: 'msg.send', cid: id, text });
    return id;
  };
  await dmWith('fixture-basic', 'Salam Basic');
  await dmWith('fixture-premium', 'Salam Premium');
  await dmWith('fixture-free', 'Salam Free');
  const { id: gid } = await (await postAs('seller', 'asrar-chat', { action: 'conv.create', type: 'group', title: 'Cercle de présence', visibility: 'public' })).json();
  for (const r of ['basic', 'premium', 'free']) await postAs(r, 'asrar-chat', { action: 'conv.join', cid: gid });
  await postAs('seller', 'asrar-chat', { action: 'msg.send', cid: gid, text: 'Bienvenue' });
  // Présences : Basic en ligne, Premium il y a 12 min, Free hier à 18:30.
  const now = Date.now();
  const yesterday = new Date(now - 86_400_000); yesterday.setHours(18, 30, 0, 0);
  const seen = { 'fixture-basic': now - 20_000, 'fixture-premium': now - 12 * 60_000, 'fixture-free': yesterday.getTime() };
  const keep = setInterval(() => { db.ref('ac_presence/fixture-basic').set(Date.now()); }, 20_000);
  await db.ref('ac_presence').update(seen);

  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  await login('seller', page);
  await db.ref('ac_presence').update(seen);
  await page.goto('/asrar-chat');
  const list = page.getByRole('tabpanel');
  const row = (name: string) => list.getByRole('button').filter({ hasText: name });
  await expect(row('Salam Basic').locator('.ac-row-presence')).toHaveText('en ligne');
  await expect(row('Salam Basic').locator('.ac-online-dot.on-avatar')).toHaveCount(1);
  await expect(row('Salam Premium').locator('.ac-row-presence')).toHaveText('il y a 12 min');
  await expect(row('Salam Premium').locator('.ac-online-dot')).toHaveCount(0);
  await expect(row('Salam Free').locator('.ac-row-presence')).toHaveText('hier');
  await expect(row('Cercle de présence').locator('.ac-row-presence')).toHaveText('1 en ligne');
  // Aucun « 0 » parasite à côté de l'avatar d'un groupe.
  await expect(row('Cercle de présence').locator('.ac-avatar-wrap')).toHaveText('C');
  await page.screenshot({ path: test.info().outputPath('presence-liste.png') });

  // Membres du groupe : en ligne ou dernière fois en ligne.
  await page.goto('/asrar-chat?c=' + encodeURIComponent(gid));
  const room = page.getByRole('dialog', { name: 'Cercle de présence' });
  await expect(room.getByText('Bienvenue')).toBeVisible();
  // En-tête : les autres membres en ligne, comme dans la liste.
  await expect(room.getByText('4 membres · 1 en ligne')).toBeVisible();
  await room.getByRole('button', { name: 'Options de la discussion' }).click();
  await room.getByRole('menuitem', { name: 'Membres' }).click();
  const sheet = page.getByRole('dialog', { name: 'Membres' });
  await expect(sheet.locator('.ac-seen.on')).toHaveCount(1);
  await expect(sheet).toContainText('vu il y a 12 min');
  await expect(sheet).toContainText('vu hier à 18:30');
  await page.screenshot({ path: test.info().outputPath('presence-membres.png') });
  clearInterval(keep);
  await page.close();
});
