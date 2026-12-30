import fs from 'node:fs';
import path from 'node:path';
import { test, expect } from './fixtures';
const { app } = require('../../server/grant');

// Partager un message hors de l'application (WhatsApp, Facebook…) : le
// fichier part avec un texte et le lien d'invitation personnel au groupe.
const VOICE = fs.readFileSync(path.join(__dirname, '..', 'fixtures', 'voice.webm'));

test('partager un vocal et un texte sur les réseaux, avec le lien vers ASRAR PRO', async ({ browser, login, postAs }) => {
  const db = app().database();
  await postAs('seller', 'asrar-chat', { action: 'me' });
  await postAs('basic', 'asrar-chat', { action: 'me' });
  const { id: cid } = await (await postAs('seller', 'asrar-chat', { action: 'conv.create', type: 'group', title: 'Cercle du partage', visibility: 'public' })).json();
  expect((await postAs('basic', 'asrar-chat', { action: 'conv.join', cid })).ok()).toBe(true);
  await postAs('seller', 'asrar-chat', { action: 'msg.send', cid, text: 'Leçon du jour : la patience' });
  const k = db.ref('ac_messages/' + cid).push().key!;
  await db.ref(`ac_messages/${cid}/${k}`).set({ uid: 'fixture-seller', at: Date.now(), asset: { id: 'ac/fixture-seller/private/partage', rt: 'video', fmt: 'webm', bytes: VOICE.length, name: 'vocal.webm', audio: true, duration: 4 } });

  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  // Feuille de partage du téléphone simulée : on garde ce qui lui est donné.
  await page.addInitScript(() => {
    (navigator as any).canShare = (d: any) => !!d;
    (navigator as any).share = async (d: any) => {
      (window as any).__shared = { text: d.text, files: (d.files || []).map((f: File) => ({ name: f.name, type: f.type, size: f.size })) };
    };
  });
  await login('basic', page);
  await page.route('https://api.cloudinary.com/**', (r) => r.fulfill({ status: 200, body: VOICE, headers: { 'content-type': 'video/webm', 'access-control-allow-origin': '*' } }));

  await page.goto('/asrar-chat?c=' + encodeURIComponent(cid));
  const room = page.getByRole('dialog', { name: 'Cercle du partage' });
  await expect(room.locator('.ac-voice')).toHaveCount(1);

  // Vocal : le fichier est joint, avec le lien d'invitation personnel.
  await room.locator('.ac-msg.has-voice .ac-msg-chev').click({ force: true });
  await page.getByRole('dialog', { name: 'Message' }).getByRole('button', { name: /Partager/ }).click();
  const sheet = page.getByRole('dialog', { name: 'Partager hors d’ASRAR PRO' });
  await expect(sheet).toContainText('Message vocal partagé depuis ASRAR PRO');
  await expect(sheet).toContainText('Le fichier est joint');
  await expect(sheet.locator('code')).toContainText('/asrar-chat?join=');
  await expect(sheet.getByRole('link', { name: 'WhatsApp' })).toHaveAttribute('href', /api\.whatsapp\.com\/send\?text=.*join%3D/);
  await page.screenshot({ path: test.info().outputPath('partage-vocal.png') });
  await sheet.getByRole('button', { name: 'Partager…' }).click();
  await expect(sheet).toHaveCount(0);
  const voice = await page.evaluate(() => (window as any).__shared);
  expect(voice.files).toEqual([{ name: 'Vocal ASRAR PRO.weba', type: 'audio/webm', size: VOICE.length }]);
  expect(voice.text).toMatch(/^🎙️ Message vocal partagé depuis ASRAR PRO\n\n👉 Rejoignez « Cercle du partage » sur ASRAR PRO : http.*\/asrar-chat\?join=[\w-]+&par=\w+$/);

  // Texte : texte + lien, sans fichier ; le partage est compté pour le parrainage.
  await room.locator('.ac-msg').filter({ hasText: 'Leçon du jour' }).locator('.ac-msg-chev').click({ force: true });
  await page.getByRole('dialog', { name: 'Message' }).getByRole('button', { name: /Partager/ }).click();
  await expect(sheet).toContainText('Le texte part avec un lien vers ASRAR PRO.');
  await sheet.getByRole('button', { name: 'Partager…' }).click();
  const text = await page.evaluate(() => (window as any).__shared);
  expect(text.files).toEqual([]);
  expect(text.text).toContain('Leçon du jour : la patience\n\n— Partagé depuis ASRAR PRO\n👉 Rejoignez « Cercle du partage »');
  const stats = (await db.ref(`ac_invites/${cid}/fixture-basic`).once('value')).val();
  expect(stats.shares).toBe(2);
  await page.close();
});
