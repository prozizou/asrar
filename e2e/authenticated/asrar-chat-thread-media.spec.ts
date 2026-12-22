import { test, expect } from './fixtures';
const { app } = require('../../server/grant');

// Commentaires d'une photo : l'image est affichée en tête du panneau, avec
// sa légende, et s'agrandit au toucher.
test('commentaires : la photo commentée est affichée', async ({ browser, login }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await context.newPage();
  await login('seller', page);
  const db = app().database();
  const cid = Object.keys((await db.ref('ac_user_convs/fixture-seller').once('value')).val())[0];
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
