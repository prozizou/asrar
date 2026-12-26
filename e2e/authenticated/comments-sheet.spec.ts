import { test, expect } from './fixtures';
const { app } = require('../../server/grant');

const many = (n: number, at0: number) => Object.fromEntries(Array.from({ length: n }, (_, i) => ['-c' + String(i).padStart(3, '0'), {
  uid: 'fixture-basic', email: 'cachee@example.test', text: i === n - 1 ? 'DERNIER commentaire avec un texte assez long pour passer sur plusieurs lignes et vérifier le retour à la ligne complet.' : i === 0 ? 'PREMIER commentaire' : 'Commentaire ' + i,
  timestamp: at0 + i * 60000, at: at0 + i * 60000,
}]));

async function check(page: any, dialog: any, tag: string) {
  await dialog.locator('.cs-sheet').evaluate((e: HTMLElement) => Promise.all(e.getAnimations().map((a) => a.finished)));
  const list = dialog.locator('.cs-list');
  const composer = dialog.locator('.cs-composer');
  const head = dialog.locator('.cs-head');
  const vh = page.viewportSize().height;
  const lb = (await list.boundingBox())!, cb = (await composer.boundingBox())!, hb = (await head.boundingBox())!;
  expect(hb.y).toBeGreaterThanOrEqual(0);
  expect(cb.y + cb.height).toBeLessThanOrEqual(vh + 1);
  expect(lb.y + lb.height).toBeLessThanOrEqual(cb.y + 1); // la saisie ne recouvre pas la liste
  expect(lb.y).toBeGreaterThanOrEqual(hb.y + hb.height - 1);
  // Premier commentaire entièrement accessible (défilement en haut).
  await list.evaluate((e: HTMLElement) => { e.scrollTop = 0; });
  const first = dialog.locator('.cs-item').first();
  let fb = (await first.boundingBox())!, lb2 = (await list.boundingBox())!;
  expect(fb.y).toBeGreaterThanOrEqual(lb2.y - 1); expect(fb.y + fb.height).toBeLessThanOrEqual(lb2.y + lb2.height + 1);
  await expect(first).toContainText('PREMIER');
  // Dernier commentaire entièrement accessible (défilement en bas).
  await list.evaluate((e: HTMLElement) => { e.scrollTop = e.scrollHeight; });
  const last = dialog.locator('.cs-item').last();
  fb = (await last.boundingBox())!;
  expect(fb.y).toBeGreaterThanOrEqual(lb2.y - 1); expect(fb.y + fb.height).toBeLessThanOrEqual(lb2.y + lb2.height + 1);
  await expect(last).toContainText('DERNIER');
  // Champ et bouton alignés.
  const ib = (await dialog.getByRole('textbox', { name: 'Votre commentaire' }).boundingBox())!, sb = (await dialog.locator('.cs-send').boundingBox())!;
  expect(Math.abs((ib.y + ib.height) - (sb.y + sb.height))).toBeLessThanOrEqual(1);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await expect(dialog.locator('.cs-send')).toContainText(/Envoyer|Envoi/);
}

test('commentaires d’un secret : panneau, clavier, envoi', async ({ page, login }) => {
  await app().database().ref('comments/protection/secret1').set(many(25, Date.now() - 3600000));
  await page.setViewportSize({ width: 360, height: 640 });
  await login('premium'); await page.goto('/asrar');
  await page.getByRole('button', { name: /Secret de test/i }).click();
  await page.getByRole('button', { name: 'Commentaires', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Commentaires' });
  await expect(dialog.locator('.cs-item')).toHaveCount(25);
  await expect(dialog.locator('.cs-count')).toHaveText('25');
  await expect(dialog.locator('.cs-name').first()).not.toHaveText(/@/);
  await expect(dialog).not.toContainText('@');
  await check(page, dialog, 'secret-ferme');
  const input = dialog.getByRole('textbox', { name: 'Votre commentaire' });
  await input.focus();
  await page.setViewportSize({ width: 360, height: 330 }); // clavier ouvert (zone visible réduite)
  await page.waitForTimeout(150);
  await check(page, dialog, 'secret-clavier');
  const send = dialog.getByRole('button', { name: 'Envoyer' });
  await expect(send).toBeDisabled();
  await input.fill('   ');
  await expect(send).toBeDisabled();
  // Échec : brouillon conservé.
  let fail = true;
  await page.route('**/api/social', async (route) => {
    if (route.request().postDataJSON()?.action !== 'comment') return route.fallback();
    await new Promise((r) => setTimeout(r, 300));
    if (fail) return route.fulfill({ status: 503, json: { error: 'Panne' } });
    return route.fallback();
  });
  await input.fill('Mon commentaire');
  await send.click();
  await expect(dialog.getByRole('button', { name: 'Envoi en cours' })).toBeDisabled();
  await expect(dialog.getByRole('alert')).toContainText('Votre texte est conservé');
  await expect(input).toHaveValue('Mon commentaire');
  fail = false;
  await dialog.getByRole('button', { name: 'Envoyer' }).click();
  await expect(input).toHaveValue('');
  await expect(dialog.locator('.cs-item')).toHaveCount(26);
  await expect(dialog.locator('.cs-item').last()).toContainText('Mon commentaire');
  await expect(dialog).not.toContainText('@');
  await page.setViewportSize({ width: 360, height: 640 });
  await dialog.getByRole('button', { name: 'Fermer les commentaires' }).click();
  await expect(dialog).toHaveCount(0);
});

test('commentaires d’un livre : même panneau', async ({ page, login, postAs }) => {
  const db = app().database();
  // L’API administrateur invalide le catalogue, comme en production.
  expect((await postAs('admin', 'admin', { action: 'save-book', key: 'bookE2E', titre: 'Livre commenté E2E', auteur: 'Auteur', pdf: 'https://example.invalid/x.pdf' })).status()).toBe(200);
  const at0 = Date.now() - 3600000;
  await db.ref('book_comments/bookE2E').set(Object.fromEntries(Object.entries(many(18, at0)).map(([k, v]: any) => [k, { uid: v.uid, name: 'cachee', text: v.text, at: v.at }])));
  await page.setViewportSize({ width: 320, height: 568 });
  await login('premium'); await page.goto('/bibliotheque');
  await page.getByRole('button', { name: 'Commentaires de « Livre commenté E2E »' }).click();
  const dialog = page.getByRole('dialog', { name: 'Commentaires — Livre commenté E2E' });
  await expect(dialog.locator('.cs-item')).toHaveCount(18);
  await check(page, dialog, 'livre-ferme');
  await dialog.getByRole('textbox', { name: 'Votre commentaire' }).focus();
  await page.setViewportSize({ width: 320, height: 300 });
  await page.waitForTimeout(150);
  await check(page, dialog, 'livre-clavier');
  await dialog.getByRole('textbox', { name: 'Votre commentaire' }).fill('Bonne lecture');
  await dialog.getByRole('button', { name: 'Envoyer' }).click();
  await expect(dialog.getByRole('textbox', { name: 'Votre commentaire' })).toHaveValue('');
  await expect(dialog.locator('.cs-item').last()).toContainText('Bonne lecture');
  await expect(dialog).not.toContainText('@');
  await db.ref('book_comments/bookE2E').remove();
  expect((await postAs('admin', 'admin', { action: 'delete-book', key: 'bookE2E' })).status()).toBe(200);
});

test('commentaires d’un secret : j’aime et réponse', async ({ page, login }) => {
  const db = app().database();
  await db.ref('comments/protection/secret1').set({ '-r001': { uid: 'fixture-basic', email: 'cachee@example.test', text: 'Commentaire à aimer', timestamp: Date.now() - 60000 } });
  await page.setViewportSize({ width: 360, height: 640 });
  await login('premium'); await page.goto('/asrar');
  await page.getByRole('button', { name: /Secret de test/i }).click();
  await page.getByRole('button', { name: 'Commentaires', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Commentaires' });
  const item = dialog.locator('.cs-item').first();
  await item.locator('.cs-like').click();
  await expect(item.locator('.cs-like')).toHaveClass(/is-on/);
  await expect.poll(async () => Object.keys((await db.ref('comments/protection/secret1/-r001/likes').once('value')).val() || {}).length).toBe(1);
  await item.locator('.cs-reply').click();
  await expect(dialog.locator('.cs-replying')).toContainText('Commentaire à aimer');
  const input = dialog.getByRole('textbox', { name: 'Votre commentaire' });
  await input.fill('Ma réponse');
  await input.press('Enter'); // nouvelle ligne, pas d'envoi
  await input.type('deuxième ligne');
  await dialog.getByRole('button', { name: 'Envoyer' }).click();
  await expect(dialog.locator('.cs-item')).toHaveCount(2);
  const reply = dialog.locator('.cs-item').last();
  await expect(reply.locator('.cs-quote')).toContainText('Commentaire à aimer');
  await expect(reply).toContainText('deuxième ligne');
  await page.screenshot({ path: '/tmp/claude-0/s/882462427185/scratchpad/secret-reply.png' });
  // Après rechargement : j'aime conservé, citation conservée.
  await page.reload();
  await page.getByRole('button', { name: /Secret de test/i }).click();
  await page.getByRole('button', { name: 'Commentaires', exact: true }).click();
  await expect(dialog.locator('.cs-item').first().locator('.cs-like')).toHaveClass(/is-on/);
  await expect(dialog.locator('.cs-item').last().locator('.cs-quote')).toContainText('Commentaire à aimer');
  await db.ref('comments/protection/secret1').remove();
});
