import { test, expect } from './fixtures';
const { app } = require('../../server/grant');

// Discussion du vendeur : profil créé à la première visite, puis un groupe.
async function ensureConv(page: any, postAs: any): Promise<string> {
  await page.goto('/asrar-chat');
  await expect(page.getByRole('button', { name: 'Discussions', exact: true })).toBeVisible();
  const existing = (await app().database().ref('ac_user_convs/fixture-seller').once('value')).val();
  if (existing) return Object.keys(existing)[0];
  const created = await postAs('seller', 'asrar-chat', { action: 'conv.create', type: 'group', title: 'Cercle ASRAR', visibility: 'public' });
  expect(created.ok()).toBe(true);
  return (await created.json()).id;
}

// Commentaires d'une photo : l'image est affichée en tête du panneau, avec
// sa légende, et s'agrandit au toucher.
test('commentaires : la photo commentée est affichée', async ({ browser, login, postAs }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await context.newPage();
  await login('seller', page);
  const db = app().database();
  const cid = await ensureConv(page, postAs);
  const mid = 'thread-photo-' + Date.now();
  await db.ref(`ac_messages/${cid}/${mid}`).set({ uid: 'fixture-seller', at: Date.now(), text: 'Belle lumière',
    asset: { id: 'ac/fixture-seller/private/photo', rt: 'image', fmt: 'png', bytes: 1000, w: 300, h: 200, name: 'photo.png' } });
  const png = Buffer.from(await page.evaluate(() => {
    const c = document.createElement('canvas'); c.width = 300; c.height = 200;
    const ctx = c.getContext('2d')!; const g = ctx.createLinearGradient(0, 0, 300, 200);
    g.addColorStop(0, '#f97316'); g.addColorStop(1, '#1e3a8a'); ctx.fillStyle = g; ctx.fillRect(0, 0, 300, 200);
    return c.toDataURL('image/png').split(',')[1];
  }), 'base64');
  await page.route(/cloudinary\.com/, (r) => r.fulfill({ status: 200, contentType: 'image/png', headers: { 'access-control-allow-origin': '*' }, body: png }));
  await page.goto(`/asrar-chat?c=${encodeURIComponent(cid)}&t=${mid}`);
  const thread = page.getByRole('dialog', { name: 'Commentaires du message' });
  const note = thread.getByRole('note', { name: 'Message de Vous' });
  await expect(note).toContainText('Belle lumière');
  await expect(note).not.toContainText('Photo');
  const img = note.locator('.ac-thread-media img');
  await expect(img).toBeVisible({ timeout: 15000 });
  expect(await img.evaluate((i: HTMLImageElement) => i.naturalWidth)).toBe(300);
  await page.screenshot({ path: test.info().outputPath('commentaires-photo.png') });
  await note.getByRole('button', { name: 'Agrandir l’image' }).click();
  await expect(page.getByRole('dialog', { name: 'Image' })).toBeVisible();
  await db.ref(`ac_messages/${cid}/${mid}`).remove();
  await context.close();
});

// Commentaires : Entrée = nouvelle ligne (rien n'est envoyé), « J'aime » et
// « Répondre » avec citation du commentaire.
test('commentaires : multiligne, j’aime et réponse', async ({ browser, login, postAs }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await context.newPage();
  await login('seller', page);
  const db = app().database();
  const cid = await ensureConv(page, postAs);
  const mid = 'thread-reply-' + Date.now();
  await db.ref(`ac_messages/${cid}/${mid}`).set({ uid: 'fixture-seller', at: Date.now(), text: 'Pratique du soir' });
  await db.ref(`ac_threads/${cid}/${mid}/c1`).set({ uid: 'fixture-seller', at: Date.now() - 60000, text: 'Comment le pratiquer ?' });
  await page.goto(`/asrar-chat?c=${encodeURIComponent(cid)}&t=${mid}`);
  const thread = page.getByRole('dialog', { name: 'Commentaires du message' });
  const list = thread.getByRole('list', { name: 'Liste des commentaires' });
  await expect(list.getByText('Comment le pratiquer ?')).toBeVisible();
  // J'aime
  await list.getByRole('button', { name: /J’aime le commentaire/ }).click();
  await expect(list.getByRole('button', { name: /Ne plus aimer/ })).toContainText('1');
  // Répondre, sur deux lignes : Entrée n'envoie rien.
  await list.getByRole('button', { name: 'Répondre à Vous' }).click();
  await expect(thread.getByRole('status')).toContainText('Réponse à Vous');
  const input = thread.getByLabel('Votre commentaire');
  await input.fill('Main au dos');
  await input.press('Enter');
  await input.pressSequentially('après la prière');
  await expect(input).toHaveValue('Main au dos\naprès la prière');
  expect(Object.keys((await db.ref(`ac_threads/${cid}/${mid}`).once('value')).val())).toHaveLength(1);
  await page.screenshot({ path: test.info().outputPath('commentaires-reponse-saisie.png') });
  await thread.getByRole('button', { name: 'Envoyer', exact: true }).click();
  const reply = list.getByRole('listitem').filter({ hasText: 'après la prière' });
  await expect(reply.getByRole('button', { name: 'Réponse à Vous' })).toContainText('Comment le pratiquer ?');
  await expect(reply.locator('.cs-text')).toHaveText('Main au dos\naprès la prière');
  await expect(thread.getByRole('status')).toHaveCount(0);
  await page.screenshot({ path: test.info().outputPath('commentaires-reponse.png') });
  await db.ref(`ac_messages/${cid}/${mid}`).remove();
  await db.ref(`ac_threads/${cid}/${mid}`).remove();
  await context.close();
});
