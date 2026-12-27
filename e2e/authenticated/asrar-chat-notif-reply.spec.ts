import { test, expect } from './fixtures';

// Bouton « Répondre » d'une notification (public/sw.js) : la discussion
// s'ouvre avec le message cité (?rep=) et la zone de saisie prête.
test('répondre depuis la notification : discussion ouverte, message cité', async ({ page, login, postAs }) => {
  test.setTimeout(90_000);
  // « me » crée le profil Asrar Chat de chaque compte au premier appel.
  await postAs('seller', 'asrar-chat', { action: 'me' });
  const basic = (await (await postAs('basic', 'asrar-chat', { action: 'me' })).json()).profile;
  const { id: cid } = await (await postAs('seller', 'asrar-chat', { action: 'conv.dm', handle: basic.handle })).json();
  const { id: mid } = await (await postAs('seller', 'asrar-chat', { action: 'msg.send', cid, text: 'Salam enleïkoum' })).json();
  await postAs('seller', 'asrar-chat', { action: 'msg.send', cid, text: 'Message suivant' });

  await page.setViewportSize({ width: 390, height: 844 });
  await login('basic', page);
  await page.goto(`/asrar-chat?c=${encodeURIComponent(cid)}&rep=${encodeURIComponent(mid)}`);
  const room = page.getByRole('dialog').filter({ has: page.getByRole('textbox', { name: 'Message' }) });
  await expect(room.getByText(/^Réponse à/)).toBeVisible();
  await expect(room.locator('small', { hasText: 'Salam enleïkoum' })).toBeVisible();
  await expect(room.getByRole('textbox', { name: 'Message' })).toBeFocused();
  await page.screenshot({ path: '/tmp/claude-0/s/882462427185/scratchpad/notif-reply.png' });
  await room.getByRole('textbox', { name: 'Message' }).fill('Malikoum salam');
  await room.getByRole('button', { name: 'Envoyer' }).click();
  // La bulle provisoire laisse place au message confirmé (une seule bulle).
  const sent = room.locator('.ac-msg.mine').filter({ hasText: 'Malikoum salam' });
  await expect(sent).toHaveCount(1);
  await expect(sent).toContainText('Salam enleïkoum');
});
