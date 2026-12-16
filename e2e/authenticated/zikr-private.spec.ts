import { test, expect } from './fixtures';
const { app } = require('../../server/grant');

// Zikr privé = personnel : pas de validation, pas de partage, invisible des autres.
test('zikr privé : personnel, sans validation ni partage, introuvable pour les autres', async ({ page, login, postAs }) => {
  const db = app().database(); const gid = 'private-perso';
  await db.ref('zikr_groups/' + gid).set({ name: 'Mon zikr perso', arabic: 'سبحان الله', transliteration: 'Soubhanallah', presetId: 'soubhanallah', target: 1000, total: 0,
    membersCount: 1, ownerUid: 'fixture-basic', ownerEmail: 'basic@asrar.test', private: true, approved: false });
  await db.ref('zikr_members/' + gid).set({ 'fixture-basic': { name: 'Moi', email: 'basic@asrar.test', fait: 0 } });
  await page.setViewportSize({ width: 390, height: 844 });

  await login('basic'); await page.goto('/zikr?item=' + gid);
  await expect(page.getByText('Zikr privé — personnel')).toBeVisible();
  await expect(page.getByText('En attente de validation')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Partager ce zikr collectif' })).toHaveCount(0);

  // Autre compte : ni dans la liste, ni par lien direct, ni adhésion possible.
  expect((await postAs('free', 'zikr', { action: 'get', groupId: gid })).status()).toBe(404);
  expect((await postAs('free', 'zikr', { action: 'join', groupId: gid, phone: '+221771234567' })).status()).toBe(403);
  const list = await (await postAs('free', 'zikr', { action: 'list' })).json();
  expect(list.groups.map((g: any) => g.id)).not.toContain(gid);
});
