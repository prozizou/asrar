import { test, expect } from './fixtures';
const { app } = require('../../server/grant');

// « écrit… » dans la liste des discussions : en direct, puis effacé quelques
// secondes après la dernière frappe ; dans un groupe, le nom de qui écrit.
test('indicateur « écrit… » dans la liste des discussions', async ({ browser, login, postAs }) => {
  const db = app().database();
  for (const r of ['seller', 'basic', 'premium']) await postAs(r, 'asrar-chat', { action: 'me' });
  const { id: dm } = await (await postAs('seller', 'asrar-chat', { action: 'conv.dm', uid: 'fixture-basic' })).json();
  await postAs('seller', 'asrar-chat', { action: 'msg.send', cid: dm, text: 'Salam, tu es là ?' });
  const { id: gid } = await (await postAs('seller', 'asrar-chat', { action: 'conv.create', type: 'group', title: 'Cercle des scribes', visibility: 'public' })).json();
  await postAs('premium', 'asrar-chat', { action: 'conv.join', cid: gid });
  await postAs('seller', 'asrar-chat', { action: 'msg.send', cid: gid, text: 'Bienvenue aux scribes' });

  const seller = await browser.newPage({ viewport: { width: 390, height: 844 } });
  await login('seller', seller);
  await seller.goto('/asrar-chat');
  const list = seller.getByRole('tabpanel');
  // Ligne de la discussion privée, repérée par son titre exact « basic ».
  const dmRow = list.locator('.ac-row').filter({ has: seller.locator('.ac-row-title', { hasText: /^basic$/ }) });
  await expect(dmRow).toContainText('Salam, tu es là ?');

  // Le correspondant écrit dans sa discussion : « écrit… » apparaît dans la liste.
  const basic = await browser.newPage({ viewport: { width: 390, height: 844 } });
  await login('basic', basic);
  await basic.goto('/asrar-chat?c=' + encodeURIComponent(dm));
  await basic.getByRole('textbox', { name: /Message/ }).pressSequentially('Oui, j’arrive', { delay: 60 });
  await expect(dmRow.locator('.ac-row-sub.typing')).toHaveText('écrit…', { timeout: 10_000 });
  await seller.screenshot({ path: test.info().outputPath('ecrit-liste.png') });
  // Plus de frappe : l'aperçu du dernier message revient.
  await expect(dmRow.locator('.ac-row-sub.typing')).toHaveCount(0, { timeout: 10_000 });
  await expect(dmRow).toContainText('Salam, tu es là ?');

  // Groupe : le nom du membre qui écrit.
  const groupRow = list.getByRole('button').filter({ hasText: 'Cercle des scribes' });
  await db.ref(`ac_typing/${gid}/fixture-premium`).set(Date.now());
  await expect(groupRow.locator('.ac-row-sub.typing')).toHaveText('premium écrit…', { timeout: 10_000 });
  await basic.close();
  await seller.close();
});
