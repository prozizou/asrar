import { test, expect } from './fixtures';
const { app } = require('../../server/grant');

// Asrar Chat : liens cliquables dans les messages (un lien d'invitation
// ASRAR PRO fait rejoindre le groupe sur place) et parrainages (qui a
// partagé le lien du groupe, combien de personnes chaque partage a amenées).
test('lien cliquable, invitation personnelle et parrainages', async ({ browser, login, postAs }) => {
  test.setTimeout(120_000);
  const db = app().database();
  const nodes = ['ac_convs', 'ac_members', 'ac_user_convs', 'ac_messages', 'ac_signals', 'ac_inbox_signals', 'ac_invites', 'ac_invite_joins'];
  await db.ref().update(Object.fromEntries(nodes.map((n) => [n, null])));

  const handles: Record<string, string> = {};
  for (const who of ['seller', 'basic', 'premium'] as const) {
    const r = await postAs(who, 'asrar-chat', { action: 'me' });
    handles[who] = (await r.json()).profile.handle;
  }
  const { id: cid } = await (await postAs('seller', 'asrar-chat', { action: 'conv.create', type: 'group', title: 'Cercle ASRAR', visibility: 'public' })).json();
  expect((await postAs('basic', 'asrar-chat', { action: 'conv.join', cid })).ok()).toBe(true);
  // Le membre partage son lien personnel et l'envoie en privé.
  const link = await (await postAs('basic', 'asrar-chat', { action: 'conv.shared', cid })).json();
  expect(link.ref).toBe(handles.basic);
  const url = `https://www.asrarpro.com/asrar-chat?join=${link.inviteCode}&par=${link.ref}`;
  const { id: dm } = await (await postAs('basic', 'asrar-chat', { action: 'conv.dm', handle: handles.premium })).json();
  expect((await postAs('basic', 'asrar-chat', { action: 'msg.send', cid: dm, text: `Rejoins-nous : ${url}. Et le site www.exemple.sn !` })).ok()).toBe(true);

  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  const page = await context.newPage();
  await login('premium', page);
  await page.goto('/asrar-chat?c=' + encodeURIComponent(dm));
  const bubble = page.locator('.ac-msg .ac-text').filter({ hasText: 'Rejoins-nous' });
  const invite = bubble.getByRole('link', { name: url });
  await expect(invite).toHaveAttribute('href', url);
  await expect(invite).not.toHaveAttribute('target', '_blank');
  const outside = bubble.getByRole('link', { name: 'www.exemple.sn' });
  await expect(outside).toHaveAttribute('href', 'https://www.exemple.sn/');
  await expect(outside).toHaveAttribute('target', '_blank');
  await expect(bubble).toContainText('. Et le site');
  await page.screenshot({ path: test.info().outputPath('chat-lien-cliquable.png') });

  // Un appui sur le lien d'invitation fait rejoindre le groupe, sans quitter l'application.
  await invite.click();
  await expect(page.getByText('Vous avez rejoint la discussion.')).toBeVisible();
  await expect(page.getByRole('dialog', { name: 'Cercle ASRAR' })).toBeVisible();
  await context.close();

  // Le propriétaire voit qui a partagé et combien de personnes chacun a amenées.
  const owner = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage();
  await login('seller', owner);
  await owner.goto('/asrar-chat?c=' + encodeURIComponent(cid));
  const room = owner.getByRole('dialog', { name: 'Cercle ASRAR' });
  await room.getByRole('button', { name: 'Options de la discussion' }).click();
  await room.getByRole('menuitem', { name: 'Inviter · parrainages' }).click();
  const sheet = owner.getByRole('dialog', { name: 'Inviter · parrainages' });
  await expect(sheet.locator('code')).toContainText(`par=${handles.seller}`);
  // Avantage du partage : 3 mois de Premium toutes les 100 personnes.
  const reward = sheet.getByRole('region', { name: 'Récompense de parrainage' });
  await expect(reward).toContainText('3 mois de Premium offerts');
  await expect(reward).toContainText('0 / 100');
  await expect(reward.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '0');
  await owner.screenshot({ path: test.info().outputPath('chat-recompense.png') });
  await expect(sheet.getByText('1 partage · 1 personne amenée au total')).toBeVisible();
  const row = sheet.locator('.ac-invite-row').first();
  await expect(row).toContainText(`@${handles.basic} · 1 partage`);
  await expect(row.getByLabel('1 personne amenée')).toBeVisible();
  await row.locator('.ac-row').first().click();
  await expect(row.locator('.ac-invite-people')).toContainText(`@${handles.premium}`);
  await owner.waitForTimeout(400);
  await owner.screenshot({ path: test.info().outputPath('chat-parrainages.png') });

  // Copier compte un partage de plus pour le propriétaire.
  await owner.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  await sheet.getByRole('button', { name: 'Copier' }).click();
  await expect(sheet.getByText('2 partages · 1 personne amenée au total')).toBeVisible();
  expect(await owner.evaluate(() => navigator.clipboard.readText())).toContain(`par=${handles.seller}`);

  // Annonce dans la liste des discussions, masquable.
  const list = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage();
  await login('basic', list);
  await list.goto('/asrar-chat');
  const banner = list.getByRole('complementary', { name: 'Premium offert' });
  await expect(banner).toContainText('à 100 personnes amenées, votre Premium est offert');
  await expect(list.getByRole('region', { name: 'Récompense de parrainage' })).toHaveCount(0);
  await list.screenshot({ path: test.info().outputPath('chat-annonce.png') });
  await banner.getByRole('button', { name: 'Masquer l’annonce' }).click();
  await expect(banner).toHaveCount(0);
  await list.reload();
  await expect(list.getByRole('button', { name: 'Discussions', exact: true })).toBeVisible();
  await expect(list.getByRole('complementary', { name: 'Premium offert' })).toHaveCount(0);
});
