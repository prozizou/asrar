import { test, expect } from './fixtures';

// Mentions « @ » dans un groupe : liste des membres après « @ », pseudonyme
// inséré, mis en valeur dans la bulle et cliquable vers le profil.
test('groupe : mentionner un membre avec @', async ({ browser, login, postAs }) => {
  test.setTimeout(120_000);
  const profiles: Record<string, any> = {};
  for (const who of ['seller', 'basic'] as const) profiles[who] = (await (await postAs(who, 'asrar-chat', { action: 'me' })).json()).profile;
  const { id: cid } = await (await postAs('seller', 'asrar-chat', { action: 'conv.create', type: 'group', title: 'Groupe mentions E2E', visibility: 'public' })).json();
  expect((await postAs('basic', 'asrar-chat', { action: 'conv.join', cid })).ok()).toBe(true);

  const owner = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage();
  await login('seller', owner);
  await owner.goto('/asrar-chat?c=' + encodeURIComponent(cid));
  const room = owner.getByRole('dialog', { name: 'Groupe mentions E2E' });
  const box = room.getByRole('textbox', { name: 'Message' });
  await box.click();
  await box.pressSequentially('Wlksalam @' + profiles.basic.handle.slice(0, 3));
  const list = room.getByRole('listbox', { name: 'Mentionner un membre' });
  const option = list.getByRole('option').filter({ hasText: '@' + profiles.basic.handle });
  await expect(option).toBeVisible();
  await owner.screenshot({ path: '/tmp/claude-0/s/882462427185/scratchpad/chat-mention-liste.png' });
  await option.getByRole('button').click();
  await expect(box).toHaveValue('Wlksalam @' + profiles.basic.handle + ' ');
  await expect(list).toHaveCount(0);
  await box.pressSequentially('bienvenue');
  await room.getByRole('button', { name: 'Envoyer' }).click();
  const mine = room.locator('.ac-msg.mine').filter({ hasText: 'bienvenue' });
  await expect(mine.locator('.ac-mention')).toHaveText('@' + profiles.basic.handle);

  // La personne citée voit son pseudonyme en surbrillance ; un appui ouvre le profil.
  const guest = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage();
  await login('basic', guest);
  await guest.goto('/asrar-chat?c=' + encodeURIComponent(cid));
  const msg = guest.getByRole('dialog', { name: 'Groupe mentions E2E' }).locator('.ac-msg').filter({ hasText: 'bienvenue' });
  const tag = msg.locator('.ac-mention.me');
  await expect(tag).toHaveText('@' + profiles.basic.handle);
  await guest.screenshot({ path: '/tmp/claude-0/s/882462427185/scratchpad/chat-mention-bulle.png' });
  await tag.click();
  await expect(guest.getByRole('dialog', { name: profiles.basic.displayName })).toBeVisible();
});
