import fs from 'node:fs';
import path from 'node:path';
import { test, expect } from './fixtures';
const { app } = require('../../server/grant');

// Messagerie : vocaux intégrés (anciens vocaux sans durée, réseau lent,
// lien expiré puis réessai, connexion bloquée), retour au message cité sur
// une page plus ancienne, « Infos du message ». Les fichiers Cloudinary sont
// simulés (route) avec un vrai vocal WebM/Opus de 4 s.
test.describe.configure({ mode: 'serial' });
const VOICE = fs.readFileSync(path.join(__dirname, '..', 'fixtures', 'voice.webm'));
// Image PNG 1×1 et petit PDF : images et documents rangés sur l'appareil.
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg==', 'base64');
const PDF = Buffer.from('%PDF-1.4\n%%EOF\n');

test('vocaux, réessai, réseau lent et retour au message cité', async ({ browser, login, postAs }) => {
  test.setTimeout(120_000);
  const db = app().database();
  const nodes = ['ac_convs', 'ac_members', 'ac_user_convs', 'ac_messages', 'ac_signals', 'ac_inbox_signals'];
  await db.ref().update(Object.fromEntries(nodes.map((n) => [n, null])));

  // Profils créés à la première visite.
  const seller = await browser.newPage();
  await login('seller', seller);
  await seller.goto('/asrar-chat');
  await expect(seller.getByRole('button', { name: 'Discussions', exact: true })).toBeVisible();
  await seller.close();
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  // Ce scénario teste le téléchargement au toucher (lien expiré, réseau lent,
  // blocage) : téléchargement automatique coupé (testé plus bas).
  await page.addInitScript(() => localStorage.setItem('ac-auto-voice', '0'));
  await login('basic', page);
  await page.goto('/asrar-chat');
  await expect(page.getByRole('button', { name: 'Discussions', exact: true })).toBeVisible();

  const res = await postAs('basic', 'asrar-chat', { action: 'conv.dm', handle: 'seller' });
  expect(res.ok()).toBe(true);
  const { id: cid } = await res.json();

  // 50 messages : le message cité tombe hors de la dernière page (40).
  const base = Date.now() - 3_600_000;
  const updates: Record<string, any> = {};
  const ids: string[] = [];
  const add = (v: any) => { const k = db.ref('ac_messages/' + cid).push().key!; ids.push(k); updates[`ac_messages/${cid}/${k}`] = { at: base + ids.length * 1000, ...v }; return k; };
  const origin = add({ uid: 'fixture-seller', text: 'Message d’origine à retrouver' });
  for (let i = 0; i < 44; i++) add({ uid: i % 3 ? 'fixture-seller' : 'fixture-basic', text: `Message ${i + 1}` });
  const asset = (id: string, extra = {}) => ({ id: `ac/fixture-seller/private/${id}`, rt: 'video', fmt: 'webm', bytes: VOICE.length, name: 'vocal.webm', ...extra });
  add({ uid: 'fixture-seller', asset: asset('ancien') }); // ancien vocal : ni durée ni marqueur audio
  add({ uid: 'fixture-seller', asset: asset('lent', { audio: true, duration: 4 }) });
  add({ uid: 'fixture-seller', asset: asset('bloque', { audio: true, duration: 4 }) });
  add({ uid: 'fixture-seller', asset: { id: 'ac/fixture-seller/private/photo', rt: 'image', fmt: 'png', bytes: PNG.length, w: 1, h: 1 } });
  add({ uid: 'fixture-seller', asset: { id: 'ac/fixture-seller/private/doc.pdf', rt: 'raw', fmt: 'pdf', bytes: PDF.length, name: 'Livre.pdf' } });
  const reply = add({ uid: 'fixture-basic', text: 'Je réponds à ton premier message', replyTo: origin });
  await db.ref().update(updates);

  const hits: Record<string, number> = {};
  let releaseStall: () => void = () => {};
  await page.route('https://api.cloudinary.com/**', async (route) => {
    const id = new URL(route.request().url()).searchParams.get('public_id')!.split('/').pop()!;
    hits[id] = (hits[id] || 0) + 1;
    const ok = () => route.fulfill({ status: 200, body: VOICE, headers: { 'content-type': 'video/webm', 'access-control-allow-origin': '*' } });
    if (id === 'photo') return route.fulfill({ status: 200, body: PNG, headers: { 'content-type': 'image/png', 'access-control-allow-origin': '*' } });
    if (id === 'doc.pdf') return route.fulfill({ status: 200, body: PDF, headers: { 'content-type': 'application/pdf', 'access-control-allow-origin': '*' } });
    if (id === 'ancien' && hits[id] === 1) return route.fulfill({ status: 401, body: 'expired', headers: { 'access-control-allow-origin': '*' } });
    if (id === 'lent') { await new Promise((r) => setTimeout(r, 2500)); return ok(); }
    if (id === 'bloque' && hits[id] === 1) { await new Promise<void>((r) => { releaseStall = r; }); return route.abort().catch(() => {}); }
    return ok();
  });

  await page.goto('/asrar-chat?c=' + encodeURIComponent(cid));
  const room = page.getByRole('dialog', { name: 'seller' });
  await expect(room.getByText('Je réponds à ton premier message')).toBeVisible();

  // Un seul lecteur intégré par vocal, sans <audio controls> ni menu « ⋮ » en double.
  await expect(room.locator('.ac-voice')).toHaveCount(3);
  await expect(room.locator('audio[controls], video')).toHaveCount(0);
  await expect(room.locator('.ac-msg-more')).toHaveCount(0);
  const [oldVoice, slowVoice, stallVoice] = [0, 1, 2].map((i) => room.locator('.ac-voice').nth(i));

  // Durée connue dès l'affichage (enregistrée à l'envoi) ; ancien vocal : « –:–– ».
  await expect(slowVoice.locator('.ac-voice-time')).toHaveText('0:04');
  await expect(oldVoice.locator('.ac-voice-time')).toHaveText('–:––');

  // Ancien vocal, lien expiré : erreur claire, puis réessai avec un lien neuf.
  await oldVoice.getByRole('button', { name: 'Lire le message vocal' }).click();
  await expect(oldVoice.getByText(/Lien expiré/)).toBeVisible();
  await page.screenshot({ path: test.info().outputPath('vocal-1-erreur.png') });
  await oldVoice.getByRole('button', { name: 'Réessayer' }).click();
  await expect(oldVoice.getByRole('button', { name: 'Mettre en pause' })).toBeVisible({ timeout: 15_000 });
  expect(hits.ancien).toBeGreaterThanOrEqual(2);
  // Durée calculée au décodage, progression qui avance.
  await expect(oldVoice.locator('.ac-voice-wave')).toHaveAttribute('aria-valuemax', '4');
  await expect(oldVoice.locator('.ac-voice-wave span.on').first()).toBeVisible({ timeout: 5000 });
  await page.screenshot({ path: test.info().outputPath('vocal-2-lecture.png') });

  // Réseau lent : état de chargement visible, puis lecture ; un seul vocal joue à la fois.
  await slowVoice.getByRole('button', { name: 'Lire le message vocal' }).click();
  await expect(slowVoice.getByText(/Chargement|Téléchargement/)).toBeVisible();
  await page.screenshot({ path: test.info().outputPath('vocal-3-chargement.png') });
  await expect(slowVoice.getByRole('button', { name: 'Mettre en pause' })).toBeVisible({ timeout: 10_000 });
  await expect(oldVoice.getByRole('button', { name: 'Mettre en pause' })).toHaveCount(0);
  // Avance par la forme d'onde.
  const wave = slowVoice.locator('.ac-voice-wave');
  const box = (await wave.boundingBox())!;
  await page.mouse.click(box.x + box.width * 0.75, box.y + box.height / 2);
  await expect.poll(async () => Number(await wave.getAttribute('aria-valuenow'))).toBeGreaterThanOrEqual(3);

  // Connexion bloquée : abandon au bout de 20 s, puis réessai.
  await stallVoice.getByRole('button', { name: 'Lire le message vocal' }).click();
  await expect(stallVoice.getByText(/Connexion trop lente/)).toBeVisible({ timeout: 25_000 });
  releaseStall();
  await stallVoice.getByRole('button', { name: 'Réessayer' }).click();
  await expect(stallVoice.getByRole('button', { name: 'Mettre en pause' })).toBeVisible({ timeout: 10_000 });

  // Le sondage (10 s) ne remet pas le lecteur à zéro.
  await stallVoice.getByRole('button', { name: 'Mettre en pause' }).click();
  const before = await stallVoice.locator('.ac-voice-wave').getAttribute('aria-valuenow');
  await page.waitForResponse((r) => r.url().includes('/api/asrar-chat') && r.request().postData()?.includes('"msg.list"') === true, { timeout: 15_000 });
  await page.waitForTimeout(300);
  await expect(stallVoice.locator('.ac-voice-wave')).toHaveAttribute('aria-valuenow', before!);

  // Image téléchargée une fois, affichée depuis l'appareil ; document rangé
  // au premier toucher (site : téléchargement du navigateur).
  const img = room.locator('.ac-media-img img');
  await expect(img).toHaveAttribute('src', /^blob:/);
  const doc = room.locator('.ac-media-doc');
  await expect(doc).toContainText('Livre.pdf');
  const [dl] = await Promise.all([page.waitForEvent('download'), doc.click()]);
  expect(dl.suggestedFilename()).toBe('Livre.pdf');
  await expect(doc).toContainText('Sur l’appareil');
  expect(hits['doc.pdf']).toBe(1);

  // Retour dans Asrar Chat (application relancée) : vocaux écoutés, images
  // et documents sont relus depuis l'appareil, sans nouveau téléchargement.
  const downloaded = { ...hits };
  await page.goto('/asrar-chat?c=' + encodeURIComponent(cid));
  await expect(room.getByText('Je réponds à ton premier message')).toBeVisible();
  for (const v of [room.locator('.ac-voice').nth(0), room.locator('.ac-voice').nth(1)]) {
    await v.getByRole('button', { name: 'Lire le message vocal' }).click();
    await expect(v.getByRole('button', { name: 'Mettre en pause' })).toBeVisible({ timeout: 5000 });
    await expect(v.getByText(/Chargement|Téléchargement/)).toHaveCount(0);
    await v.getByRole('button', { name: 'Mettre en pause' }).click();
  }
  // Ancien vocal sans durée enregistrée : durée relue du cache dès l'affichage.
  await page.goto('/asrar-chat?c=' + encodeURIComponent(cid));
  await expect(room.locator('.ac-voice').nth(0).locator('.ac-voice-time')).toHaveText('0:04');
  await expect(img).toHaveAttribute('src', /^blob:/);
  await expect(doc).toContainText('Sur l’appareil');
  const [again] = await Promise.all([page.waitForEvent('download'), doc.click()]);
  expect(again.suggestedFilename()).toBe('Livre.pdf');
  expect(hits.ancien).toBe(downloaded.ancien);
  expect(hits.lent).toBe(downloaded.lent);
  expect(hits.photo).toBe(downloaded.photo);
  expect(hits['doc.pdf']).toBe(1);

  // Citation : auteur + aperçu ; toucher → retour au message d'origine (page plus ancienne).
  const quote = room.getByRole('button', { name: 'Voir le message cité de seller' });
  await expect(quote).toContainText('Message d’origine à retrouver');
  await expect(room.locator('#ac-m-' + origin)).toHaveCount(0);
  await quote.click();
  await expect(room.locator('#ac-m-' + origin)).toBeInViewport({ timeout: 10_000 });
  await expect(room.locator('#ac-m-' + origin)).toHaveClass(/flash/);
  await page.screenshot({ path: test.info().outputPath('vocal-4-message-cite.png') });

  // Actions à l'appui long / clic droit ; « Infos du message » sur mon message.
  await room.locator('#ac-m-' + reply + ' .ac-bubble').click({ button: 'right' });
  const actions = page.getByRole('dialog', { name: 'Message' });
  await actions.getByRole('button', { name: 'Infos du message' }).click();
  const info = page.getByRole('dialog', { name: 'Infos du message' });
  await expect(info.getByText(/Envoyé ·/)).toBeVisible();
  // Message daté d'avant la dernière lecture du correspondant : lu.
  await expect(info.getByText('Lu', { exact: true })).toBeVisible();
  await page.screenshot({ path: test.info().outputPath('vocal-5-infos.png') });
});

test('téléchargement automatique des vocaux, lecture immédiate', async ({ browser, login }) => {
  test.setTimeout(60_000);
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  await login('basic', page);
  const hits: Record<string, number> = {};
  await page.route('https://api.cloudinary.com/**', async (route) => {
    const id = new URL(route.request().url()).searchParams.get('public_id')!.split('/').pop()!;
    hits[id] = (hits[id] || 0) + 1;
    if (id === 'photo') return route.fulfill({ status: 200, body: PNG, headers: { 'content-type': 'image/png', 'access-control-allow-origin': '*' } });
    if (id === 'lent') await new Promise((r) => setTimeout(r, 1500));
    return route.fulfill({ status: 200, body: VOICE, headers: { 'content-type': 'video/webm', 'access-control-allow-origin': '*' } });
  });
  const convs = (await app().database().ref('ac_user_convs/fixture-basic').once('value')).val();
  const cid = Object.keys(convs)[0];
  // Durée enregistrée fausse (estimation Cloudinary d'un WebM du micro :
  // 61 fois trop) : la durée réelle du fichier la remplace.
  const msgs = (await app().database().ref('ac_messages/' + cid).once('value')).val();
  const bad = Object.keys(msgs).find((k) => String(msgs[k].asset?.id || '').endsWith('/bloque'))!;
  await app().database().ref(`ac_messages/${cid}/${bad}/asset/duration`).set(244);
  await page.goto('/asrar-chat?c=' + encodeURIComponent(cid));
  const room = page.getByRole('dialog', { name: 'seller' });
  await expect(room.getByText('Je réponds à ton premier message')).toBeVisible();
  const voices = room.locator('.ac-voice');
  await expect(voices).toHaveCount(3);
  // Sans aucun toucher : chaque vocal affiché est téléchargé une fois.
  for (let i = 0; i < 3; i++) await voices.nth(i).scrollIntoViewIfNeeded();
  await expect.poll(() => ['ancien', 'lent', 'bloque'].map((k) => hits[k] || 0)).toEqual([1, 1, 1]);
  // Forme d'onde et durée réelles de l'ancien vocal (sans durée enregistrée).
  await expect(voices.nth(0).locator('.ac-voice-time')).toHaveText('0:04');
  await expect(voices.nth(2).locator('.ac-voice-time')).toHaveText('0:04');
  // La progression avance pendant la lecture (barres allumées).
  await voices.nth(2).getByRole('button', { name: 'Lire le message vocal' }).click();
  await expect.poll(() => voices.nth(2).locator('.ac-voice-wave span.on').count(), { timeout: 4000 }).toBeGreaterThan(5);
  // Glissement sur la forme d'onde pendant la lecture : position visée
  // affichée, aucun chargement, compteur et curseur d'accord, lecture
  // poursuivie depuis la position choisie.
  const v = voices.nth(2);
  const wave = v.locator('.ac-voice-wave');
  const box = (await wave.boundingBox())!;
  const y = box.y + box.height / 2;
  await page.mouse.move(box.x + box.width * 0.1, y);
  await page.mouse.down();
  for (const f of [0.3, 0.6, 0.9, 0.5]) {
    await page.mouse.move(box.x + box.width * f, y, { steps: 4 });
    await expect(v.locator('.ac-voice-time')).toHaveText(`0:0${Math.round(f * 4)}`);
    await expect(wave).toHaveAttribute('aria-valuenow', String(Math.round(f * 4)));
    await expect(v.getByRole('button', { name: 'Mettre en pause' })).toBeVisible();
  }
  await page.mouse.up();
  await expect(v.getByRole('button', { name: 'Mettre en pause' })).toBeVisible();
  const at = await page.evaluate(() => [...document.querySelectorAll('audio')].find((a) => !a.paused)?.currentTime ?? -1);
  expect(at).toBeGreaterThanOrEqual(1.8);
  expect(at).toBeLessThan(3.5);
  // Jamais plus que la durée réelle.
  for (let i = 0; i < 6; i++) {
    expect(await v.locator('.ac-voice-time').textContent()).toMatch(/^0:0[0-4]$/);
    await page.waitForTimeout(150);
  }
  await v.getByRole('button', { name: 'Mettre en pause' }).click();
  // En pause : le déplacement garde la pause, puis la lecture repart de là.
  await page.mouse.click(box.x + box.width * 0.75, y);
  await expect(v.getByRole('button', { name: 'Lire le message vocal' })).toBeVisible();
  await expect(v.locator('.ac-voice-time')).toHaveText('0:03');
  await v.getByRole('button', { name: 'Lire le message vocal' }).click();
  await expect(v.getByRole('button', { name: 'Mettre en pause' })).toBeVisible();
  const resumed = await page.evaluate(() => [...document.querySelectorAll('audio')].find((a) => !a.paused)?.currentTime ?? -1);
  expect(resumed).toBeGreaterThanOrEqual(2.7);
  await v.getByRole('button', { name: 'Mettre en pause' }).click();
  // Vitesse de lecture, comme WhatsApp : bouton à la place de la photo une
  // fois l'écoute commencée, 1× → 1,5× → 2× → 1×, retenue pour tous les vocaux.
  await page.mouse.click(box.x + box.width * 0.05, y);
  const speed = v.getByRole('button', { name: /Vitesse de lecture/ });
  await expect(speed).toHaveText('1×');
  await speed.click();
  await expect(speed).toHaveText('1,5×');
  await speed.click();
  await expect(speed).toHaveText('2×');
  expect(await page.evaluate(() => localStorage.getItem('ac-voice-rate'))).toBe('2');
  await v.getByRole('button', { name: 'Lire le message vocal' }).click();
  await expect.poll(() => page.evaluate(() => [...document.querySelectorAll('audio')].find((a) => !a.paused)?.playbackRate ?? 0)).toBe(2);
  await v.getByRole('button', { name: 'Mettre en pause' }).click();
  await speed.click();
  await expect(speed).toHaveText('1×');
  expect(await page.evaluate(() => localStorage.getItem('ac-voice-rate'))).toBe('1');
  // Fin d'un vocal : le suivant démarre seul.
  const first = voices.nth(0), second = voices.nth(1);
  await first.getByRole('button', { name: 'Lire le message vocal' }).click();
  await expect(first.getByRole('button', { name: 'Mettre en pause' })).toBeVisible();
  const fb = (await first.locator('.ac-voice-wave').boundingBox())!;
  await page.mouse.click(fb.x + fb.width * 0.98, fb.y + fb.height / 2);
  await expect(second.getByRole('button', { name: 'Mettre en pause' })).toBeVisible({ timeout: 5000 });
  await expect(first.getByRole('button', { name: 'Lire le message vocal' })).toBeVisible();
  await second.getByRole('button', { name: 'Mettre en pause' }).click();
  // Lecture immédiate, sans nouveau téléchargement ni état « Chargement ».
  for (let i = 0; i < 3; i++) {
    const v = voices.nth(i);
    await v.getByRole('button', { name: 'Lire le message vocal' }).click();
    await expect(v.getByRole('button', { name: 'Mettre en pause' })).toBeVisible({ timeout: 3000 });
    await v.getByRole('button', { name: 'Mettre en pause' }).click();
  }
  expect(['ancien', 'lent', 'bloque'].map((k) => hits[k])).toEqual([1, 1, 1]);
  await page.close();
});

test('écran tactile : appui long, micro/envoyer, chronomètre et annulation du vocal', async ({ browser, login }) => {
  test.setTimeout(60_000);
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  // Micro simulé : une tonne générée par Web Audio.
  await context.addInitScript(() => {
    navigator.mediaDevices.getUserMedia = async () => {
      const ctx = new AudioContext();
      const osc = ctx.createOscillator();
      const dest = ctx.createMediaStreamDestination();
      osc.connect(dest); osc.start();
      return dest.stream;
    };
  });
  const page = await context.newPage();
  await login('basic', page);
  const cid = (await app().database().ref('ac_user_convs/fixture-basic').once('value')).val();
  await page.goto('/asrar-chat?c=' + encodeURIComponent(Object.keys(cid)[0]));
  const room = page.getByRole('dialog', { name: 'seller' });
  await expect(room.getByText('Je réponds à ton premier message')).toBeVisible();
  let sends = 0;
  page.on('request', (r) => { if (r.url().includes('/api/asrar-chat') && r.postData()?.includes('"msg.send"')) sends++; });

  // Pas de bouton d'actions sur les bulles en tactile : appui long.
  await expect(room.locator('.ac-msg-chev').first()).toBeHidden();
  const bubble = room.locator('.ac-msg').filter({ hasText: 'Je réponds à ton premier message' }).locator('.ac-bubble');
  const b = (await bubble.boundingBox())!;
  const at = { clientX: b.x + 20, clientY: b.y + b.height / 2, pointerType: 'touch', isPrimary: true, pointerId: 7, bubbles: true };
  await bubble.dispatchEvent('pointerdown', at);
  await page.waitForTimeout(650);
  await bubble.dispatchEvent('pointerup', at);
  await expect(page.getByRole('dialog', { name: 'Message' })).toBeVisible();
  await page.getByRole('dialog', { name: 'Message' }).getByRole('button', { name: 'Fermer' }).click();
  // Appui bref : rien ne s'ouvre.
  await bubble.dispatchEvent('pointerdown', at);
  await page.waitForTimeout(150);
  await bubble.dispatchEvent('pointerup', at);
  await page.waitForTimeout(500);
  await expect(page.getByRole('dialog', { name: 'Message' })).toHaveCount(0);

  // Micro ↔ envoyer selon le texte saisi.
  const field = room.getByLabel('Message', { exact: true });
  await expect(room.getByRole('button', { name: 'Enregistrer un message vocal' })).toBeVisible();
  await field.fill('مرحبا');
  await expect(room.getByRole('button', { name: 'Envoyer', exact: true })).toBeVisible();
  await expect(room.getByRole('button', { name: 'Enregistrer un message vocal' })).toHaveCount(0);
  await field.fill('');

  // Enregistrement : chronomètre, puis annulation sans envoi.
  await room.getByRole('button', { name: 'Enregistrer un message vocal' }).click();
  const timer = room.getByRole('timer');
  await expect(timer).toContainText('0:0');
  await expect(timer.locator('.ac-rec-time')).toHaveText(/0:0[2-9]/, { timeout: 5000 });
  await page.screenshot({ path: test.info().outputPath('vocal-6-enregistrement.png') });
  await room.getByRole('button', { name: 'Annuler le vocal' }).click();
  await expect(timer).toHaveCount(0);
  await expect(room.getByRole('button', { name: 'Enregistrer un message vocal' })).toBeVisible();
  await page.waitForTimeout(800);
  expect(sends).toBe(0);
  await context.close();
});
