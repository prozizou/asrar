import { test, expect } from './fixtures';
const { app } = require('../../server/grant');

// Groupe privé avec approbation : le lien d'invitation envoie une demande,
// un administrateur l'accepte depuis le groupe.
test('groupe privé : demande d’adhésion approuvée par l’administrateur', async ({ browser, login, postAs }) => {
  test.setTimeout(120_000);
  const db = app().database();
  for (const who of ['seller', 'basic'] as const) await postAs(who, 'asrar-chat', { action: 'me' });
  const { id: cid } = await (await postAs('seller', 'asrar-chat', { action: 'conv.create', type: 'group', title: 'Cercle privé E2E', visibility: 'private', approval: true })).json();
  const { conv } = await (await postAs('seller', 'asrar-chat', { action: 'conv.get', cid })).json();
  await db.ref(`ac_join_requests/${cid}`).remove();

  // Le visiteur ouvre le lien : demande envoyée, pas d'accès au groupe.
  const guest = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage();
  await login('basic', guest);
  await guest.goto('/asrar-chat?join=' + conv.inviteCode);
  await expect(guest.getByText('Demande envoyée. Un administrateur du groupe doit l’accepter')).toBeVisible();
  await expect(guest.getByRole('dialog', { name: 'Cercle privé E2E' })).toHaveCount(0);
  expect((await db.ref(`ac_members/${cid}/fixture-basic`).once('value')).val()).toBeNull();

  // L'administrateur voit le bandeau, ouvre les demandes et accepte.
  const owner = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage();
  await login('seller', owner);
  await owner.goto('/asrar-chat?c=' + encodeURIComponent(cid));
  const room = owner.getByRole('dialog', { name: 'Cercle privé E2E' });
  await room.getByRole('button', { name: /1 demande d’adhésion en attente/ }).click();
  const sheet = owner.getByRole('dialog', { name: 'Demandes d’adhésion' });
  await expect(sheet.locator('.ac-member')).toHaveCount(1);
  await owner.screenshot({ path: '/tmp/claude-0/s/882462427185/scratchpad/chat-demandes.png' });
  await sheet.getByRole('button', { name: /^Accepter / }).click();
  await expect(owner.getByText('a rejoint le groupe.')).toBeVisible();
  await expect(sheet.getByText('Aucune demande en attente.')).toBeVisible();
  await expect.poll(async () => (await db.ref(`ac_members/${cid}/fixture-basic/role`).once('value')).val()).toBe('member');
  await sheet.getByRole('button', { name: /Fermer/ }).first().click();
  await expect(room.getByRole('button', { name: /demande d’adhésion en attente/ })).toHaveCount(0);

  // Le réglage est visible dans les infos du groupe.
  await room.getByRole('button', { name: 'Options de la discussion' }).click();
  await room.getByRole('menuitem', { name: 'Infos' }).click();
  const info = owner.getByRole('dialog', { name: 'Groupe' });
  await expect(info.getByRole('checkbox', { name: /Approuver les nouveaux membres/ })).toBeChecked();
  await owner.screenshot({ path: '/tmp/claude-0/s/882462427185/scratchpad/chat-approbation.png' });

  // Le nouveau membre ouvre le groupe.
  await guest.goto('/asrar-chat?c=' + encodeURIComponent(cid));
  await expect(guest.getByRole('dialog', { name: 'Cercle privé E2E' }).getByRole('textbox')).toBeVisible();
});
