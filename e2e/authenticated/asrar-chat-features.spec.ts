import { test, expect } from './fixtures';
const { app } = require('../../server/grant');

// Asrar Chat : membres en ligne, menu « Joindre » (sondage avec échéance),
// emojis et stickers, envoi confirmé (échec puis réessai), commentaires
// sous un message, messages supprimés retirés, vocal en pause écouté
// avant l'envoi.
test.describe.configure({ mode: 'serial' });

test('en ligne, sondage, stickers, envoi confirmé, commentaires et suppression', async ({ browser, login, postAs }) => {
  test.setTimeout(150_000);
  const db = app().database();
  const nodes = ['ac_convs', 'ac_members', 'ac_user_convs', 'ac_messages', 'ac_signals', 'ac_inbox_signals', 'ac_threads', 'ac_poll_votes'];
  await db.ref().update(Object.fromEntries(nodes.map((n) => [n, null])));

  // Profils créés à la première visite.
  for (const who of ['seller', 'basic'] as const) {
    const p = await browser.newPage();
    await login(who, p);
    await p.goto('/asrar-chat');
    await expect(p.getByRole('button', { name: 'Discussions', exact: true })).toBeVisible();
    await p.close();
  }
  const created = await postAs('seller', 'asrar-chat', { action: 'conv.create', type: 'group', title: 'Cercle du soir', visibility: 'public' });
  expect(created.ok()).toBe(true);
  const { id: cid } = await created.json();
  expect((await postAs('basic', 'asrar-chat', { action: 'conv.join', cid })).ok()).toBe(true);
  expect((await postAs('seller', 'asrar-chat', { action: 'msg.send', cid, text: 'Bienvenue à tous' })).ok()).toBe(true);
  // Le membre lit la discussion : il est « en ligne ».
  expect((await postAs('basic', 'asrar-chat', { action: 'msg.list', cid })).ok()).toBe(true);

  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  const page = await context.newPage();
  await login('seller', page);
  await page.goto('/asrar-chat?c=' + encodeURIComponent(cid));
  const room = page.getByRole('dialog', { name: 'Cercle du soir' });
  await expect(room.getByText('Bienvenue à tous')).toBeVisible();

  // Présence : nombre dans l'en-tête, liste dans le menu.
  await expect(room.getByText(/2 membres · 1 en ligne/)).toBeVisible(); // l'autre membre (sans soi)
  await room.getByRole('button', { name: 'Options de la discussion' }).click();
  await room.getByRole('menuitem', { name: /En ligne · 2/ }).click();
  const onlineSheet = page.getByRole('dialog', { name: 'En ligne · 2' });
  await expect(onlineSheet.getByText('(vous)')).toBeVisible();
  await page.screenshot({ path: test.info().outputPath('features-1-en-ligne.png') });
  await onlineSheet.getByRole('button', { name: 'Fermer' }).click();

  // Emoji inséré dans le texte, puis sticker envoyé directement.
  const field = room.getByLabel('Message', { exact: true });
  await room.getByRole('button', { name: 'Emojis et stickers' }).click();
  const panel = room.getByRole('dialog', { name: 'Emojis et stickers' });
  await panel.getByRole('tab', { name: 'Gestes' }).click();
  await panel.getByRole('button', { name: 'Insérer 🤲' }).click();
  await expect(field).toHaveValue('🤲');
  await page.screenshot({ path: test.info().outputPath('features-2-emojis.png') });
  await panel.getByRole('tab', { name: 'Stickers' }).click();
  await page.screenshot({ path: test.info().outputPath('features-3-stickers.png') });
  await panel.getByRole('button', { name: 'Envoyer le sticker Bismillah', exact: false }).first().click();
  await expect(room.locator('.ac-msg:not(.pending) .ac-sticker.words')).toHaveCount(1);
  // Le sticker part et le panneau se referme.
  await expect(panel).toHaveCount(0);

  // Envoi confirmé : un premier essai échoue, « Réessayer » l'envoie.
  let failNext = true;
  await page.route('**/api/asrar-chat', async (route) => {
    if (failNext && route.request().postData()?.includes('"msg.send"')) { failNext = false; return route.abort('internetdisconnected'); }
    return route.continue();
  });
  await field.fill('🤲 Qu’Allah nous guide');
  await room.getByRole('button', { name: 'Envoyer', exact: true }).click();
  const pending = room.locator('.ac-msg.pending');
  await expect(pending.getByText('Non envoyé')).toBeVisible();
  await page.screenshot({ path: test.info().outputPath('features-4-non-envoye.png') });
  await pending.getByRole('button', { name: 'Réessayer' }).click();
  await expect(pending).toHaveCount(0);
  await expect(room.locator('.ac-msg:not(.pending)').filter({ hasText: 'Qu’Allah nous guide' })).toHaveCount(1);
  await page.unroute('**/api/asrar-chat');

  // Sondage depuis le menu « Joindre », avec date de fin.
  await room.getByRole('button', { name: 'Joindre' }).click();
  await expect(room.getByRole('menu', { name: 'Joindre' })).toBeVisible();
  await expect(room.getByRole('menuitem', { name: 'Gratuit ou payant' })).toBeVisible();
  await page.screenshot({ path: test.info().outputPath('features-5-joindre.png') });
  await room.getByRole('menuitem', { name: 'Sondage' }).click();
  const pollSheet = page.getByRole('dialog', { name: 'Nouveau sondage' });
  await pollSheet.getByLabel('Question').fill('Quel jour pour le dhikr ?');
  await pollSheet.getByLabel('Réponse 1').fill('Jeudi');
  await pollSheet.getByLabel('Réponse 2').fill('Vendredi');
  await pollSheet.getByLabel('Fin du sondage').selectOption('3d');
  await pollSheet.getByRole('button', { name: 'Envoyer le sondage' }).click();
  await expect(pollSheet).toHaveCount(0);
  const poll = room.getByRole('group', { name: 'Sondage : Quel jour pour le dhikr ?' });
  await expect(poll.getByText(/Se termine dans (7[0-2]) h|Se termine le/)).toBeVisible();
  await poll.getByRole('radio', { name: /Vendredi/ }).click();
  await expect(poll.getByText('1 vote')).toBeVisible();
  await expect(poll.getByRole('radio', { name: /Vendredi/ })).toHaveAttribute('aria-checked', 'true');
  await page.screenshot({ path: test.info().outputPath('features-6-sondage.png') });

  // Commentaires sous un message (discussion parallèle).
  const welcome = room.locator('.ac-msg').filter({ hasText: 'Bienvenue à tous' });
  await welcome.locator('.ac-bubble').click();
  const b = (await welcome.locator('.ac-bubble').boundingBox())!;
  const at = { clientX: b.x + 20, clientY: b.y + b.height / 2, pointerType: 'touch', isPrimary: true, pointerId: 9, bubbles: true };
  await welcome.locator('.ac-bubble').dispatchEvent('pointerdown', at);
  await page.waitForTimeout(650);
  await welcome.locator('.ac-bubble').dispatchEvent('pointerup', at);
  await page.getByRole('dialog', { name: 'Message' }).getByRole('button', { name: /Commenter/ }).click();
  const thread = page.getByRole('dialog', { name: 'Commentaires du message' });
  await expect(thread.getByRole('note', { name: 'Message de Vous' })).toContainText('Bienvenue à tous');
  await thread.getByLabel('Votre commentaire').fill('Merci, barakallahou fik');
  await thread.getByRole('button', { name: 'Envoyer', exact: true }).click();
  await expect(thread.getByRole('list', { name: 'Liste des commentaires' }).getByText('Merci, barakallahou fik')).toBeVisible();
  await expect(thread.getByRole('button', { name: 'Envoyer', exact: true })).toBeVisible();
  await page.screenshot({ path: test.info().outputPath('features-7-commentaires.png') });
  await thread.getByRole('button', { name: 'Fermer les commentaires' }).click();
  await expect(welcome.getByRole('button', { name: '1 commentaire' })).toBeVisible();

  // Un message supprimé disparaît (pas de « Message supprimé »).
  page.on('dialog', (d) => d.accept());
  const guide = room.locator('.ac-msg').filter({ hasText: 'Qu’Allah nous guide' });
  const g = (await guide.locator('.ac-bubble').boundingBox())!;
  const gat = { ...at, clientX: g.x + 20, clientY: g.y + g.height / 2 };
  await guide.locator('.ac-bubble').dispatchEvent('pointerdown', gat);
  await page.waitForTimeout(650);
  await guide.locator('.ac-bubble').dispatchEvent('pointerup', gat);
  await page.getByRole('dialog', { name: 'Message' }).getByRole('button', { name: 'Supprimer pour tous' }).click();
  await expect(guide).toHaveCount(0);
  await expect(room.getByText(/Message supprimé|Ce message a été supprimé/)).toHaveCount(0);

  // Le membre voit le sondage, vote et lit le commentaire.
  await context.close();
  const context2 = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const other = await context2.newPage();
  await login('basic', other);
  await other.goto('/asrar-chat?c=' + encodeURIComponent(cid));
  const room2 = other.getByRole('dialog', { name: 'Cercle du soir' });
  const poll2 = room2.getByRole('group', { name: 'Sondage : Quel jour pour le dhikr ?' });
  await expect(poll2.getByText('1 vote')).toBeVisible();
  await expect(room2.getByText('Qu’Allah nous guide')).toHaveCount(0);
  await expect(room2.getByRole('menuitem', { name: 'Gratuit ou payant' })).toHaveCount(0);
  await room2.getByRole('button', { name: '1 commentaire' }).click();
  await expect(other.getByRole('dialog', { name: 'Commentaires du message' }).getByText('Merci, barakallahou fik')).toBeVisible();
  await context2.close();
});

test('vocal : pause, écoute avant l’envoi, reprise puis envoi', async ({ browser, login }) => {
  test.setTimeout(60_000);
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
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
  await login('seller', page);
  const convs = (await app().database().ref('ac_user_convs/fixture-seller').once('value')).val();
  const cid = Object.keys(convs)[0];
  await page.goto('/asrar-chat?c=' + encodeURIComponent(cid));
  const room = page.getByRole('dialog', { name: 'Cercle du soir' });
  await expect(room.getByText('Bienvenue à tous')).toBeVisible();
  let sends = 0;
  await page.route('https://api.cloudinary.com/**', (route) => route.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' },
    body: JSON.stringify({ public_id: 'ac/fixture-seller/private/vocal', resource_type: 'video', format: 'webm', bytes: 2000, secure_url: 'https://res.cloudinary.com/x/video/upload/vocal.webm' }) }));
  page.on('request', (r) => { if (r.url().includes('/api/asrar-chat') && r.postData()?.includes('"msg.send"')) sends++; });
  // Signature Cloudinary simulée (pas de clés dans l'émulateur).
  await page.route('**/api/asrar-chat', (route) => (route.request().postData()?.includes('"upload.sign"')
    ? route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ cloudName: 'demo', apiKey: 'k', timestamp: 1, signature: 's', folder: 'ac/fixture-seller/private', type: 'authenticated', allowed_formats: 'webm' }) })
    : route.continue()));

  await room.getByRole('button', { name: 'Enregistrer un message vocal' }).click();
  await expect(room.getByRole('timer').locator('.ac-rec-time')).toHaveText(/0:0[2-9]/, { timeout: 5000 });
  await room.getByRole('button', { name: 'Mettre l’enregistrement en pause' }).click();
  await expect(room.getByRole('button', { name: 'Écouter l’enregistrement' })).toBeVisible();
  await page.screenshot({ path: test.info().outputPath('features-8-vocal-pause.png') });
  await room.getByRole('button', { name: 'Écouter l’enregistrement' }).click();
  await expect(room.getByRole('button', { name: 'Mettre l’écoute en pause' })).toBeVisible();
  // La pause n'envoie rien ; la reprise continue le même vocal.
  expect(sends).toBe(0);
  await room.getByRole('button', { name: 'Reprendre l’enregistrement' }).click();
  await expect(room.getByRole('button', { name: 'Mettre l’enregistrement en pause' })).toBeVisible();
  await room.getByRole('button', { name: 'Envoyer le vocal' }).click();
  await expect.poll(() => sends, { timeout: 15_000 }).toBeGreaterThan(0);
  await expect(room.locator('.ac-msg.pending')).toHaveCount(0, { timeout: 15_000 });
  await expect(room.locator('.ac-voice')).toHaveCount(1);
  await context.close();
});

test('photo convertie en WebP réduit avant l’envoi', async ({ browser, login }) => {
  test.setTimeout(60_000);
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await context.newPage();
  await login('seller', page);
  const convs = (await app().database().ref('ac_user_convs/fixture-seller').once('value')).val();
  // Historique lent : chargement affiché, jamais « Aucun message ».
  await page.route('**/api/asrar-chat', async (route) => {
    if (route.request().postData()?.includes('"msg.list"')) await new Promise((r) => setTimeout(r, 1500));
    return route.fallback();
  });
  await page.goto('/asrar-chat?c=' + encodeURIComponent(Object.keys(convs)[0]));
  const room = page.getByRole('dialog', { name: 'Cercle du soir' });
  await expect(room.getByText('Chargement des messages…')).toBeVisible();
  await expect(room.getByText(/Aucun message|Dites bonjour/)).toHaveCount(0);
  await expect(room.getByText('Bienvenue à tous')).toBeVisible();
  await expect(room.getByText('Chargement des messages…')).toHaveCount(0);
  // Photo PNG 3000×2000 (dégradé bruité) générée dans le navigateur.
  const png = Buffer.from(await page.evaluate(async () => {
    const c = document.createElement('canvas'); c.width = 3000; c.height = 2000;
    const ctx = c.getContext('2d')!;
    const g = ctx.createLinearGradient(0, 0, 3000, 2000); g.addColorStop(0, '#c2410c'); g.addColorStop(1, '#1e3a8a');
    ctx.fillStyle = g; ctx.fillRect(0, 0, 3000, 2000);
    for (let i = 0; i < 4000; i++) { ctx.fillStyle = `hsl(${i % 360},70%,50%)`; ctx.fillRect((i * 7919) % 3000, (i * 104729) % 2000, 12, 12); }
    return c.toDataURL('image/png').split(',')[1];
  }), 'base64');
  let sent: { type: string; size: number; w: number; h: number } | null = null;
  await page.route('**/api/asrar-chat', (route) => (route.request().postData()?.includes('"upload.sign"')
    ? route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ cloudName: 'demo', apiKey: 'k', timestamp: 1, signature: 's', folder: 'ac/fixture-seller/private', type: 'private', allowed_formats: 'jpg,png,webp' }) })
    : route.continue()));
  await page.route('https://api.cloudinary.com/**', (route) => route.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' },
    body: JSON.stringify({ public_id: 'ac/fixture-seller/private/photo', resource_type: 'image', format: 'webp', bytes: 1000, width: 2048, height: 1365 }) }));
  // Fichier réellement envoyé : relu au moment de l'envoi.
  await page.evaluate(() => {
    const send = XMLHttpRequest.prototype.send;
    XMLHttpRequest.prototype.send = function (body: any) {
      const f = body instanceof FormData ? body.get('file') : null;
      if (f instanceof Blob) {
        createImageBitmap(f).then((b) => { (window as any).__sent = { type: f.type, size: f.size, w: b.width, h: b.height }; });
      }
      return send.call(this, body);
    };
  });
  await room.locator('input[type=file][accept="image/*,video/*"]').setInputFiles({ name: 'photo.png', mimeType: 'image/png', buffer: png });
  // Confirmation avant l'envoi : aperçu, destinataire, légende ; rien ne part avant « Envoyer ».
  const confirm = page.getByRole('dialog', { name: 'Envoyer la photo ?' });
  await expect(confirm.getByRole('img', { name: 'Aperçu de photo.png' })).toBeVisible();
  await expect(confirm).toContainText('à Cercle du soir');
  await page.waitForTimeout(300);
  expect(await page.evaluate(() => (window as any).__sent || null)).toBeNull();
  await page.screenshot({ path: test.info().outputPath('features-confirmation-photo.png') });
  await confirm.getByLabel(/Légende/).fill('Belle lumière');
  // Toucher le fond (ex. pour fermer le clavier) ou « retour » ne fait pas
  // perdre la photo et sa légende (retour utilisateurs du 30/12/2026).
  await page.mouse.click(8, 8);
  await page.keyboard.press('Escape');
  await expect(confirm).toBeVisible();
  await expect(confirm.getByLabel(/Légende/)).toHaveValue('Belle lumière');
  await confirm.getByRole('button', { name: 'Envoyer' }).click();
  await expect(confirm).toHaveCount(0);
  await expect.poll(() => page.evaluate(() => (window as any).__sent || null), { timeout: 20_000 }).not.toBeNull();
  sent = await page.evaluate(() => (window as any).__sent);
  expect(sent!.type).toBe('image/webp');
  expect([sent!.w, sent!.h]).toEqual([2048, 1365]);
  expect(sent!.size).toBeLessThan(png.length / 2);
  console.log(`photo : PNG ${Math.round(png.length / 1024)} Ko → WebP ${Math.round(sent!.size / 1024)} Ko`);
  // La photo et sa légende restent affichées une fois l'envoi confirmé.
  const bubble = room.locator('.ac-msg.mine:not(.pending)').filter({ hasText: 'Belle lumière' });
  await expect(bubble).toBeVisible({ timeout: 15_000 });
  await page.waitForTimeout(6000);
  await expect(bubble).toBeVisible();
  await page.screenshot({ path: '/tmp/claude-0/s/882462427185/scratchpad/photo-legende.png' });
  await context.close();
});

test('document : annuler n’envoie rien, confirmer envoie', async ({ browser, login }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await context.newPage();
  await login('seller', page);
  const convs = (await app().database().ref('ac_user_convs/fixture-seller').once('value')).val();
  await page.goto('/asrar-chat?c=' + encodeURIComponent(Object.keys(convs)[0]));
  const room = page.getByRole('dialog', { name: 'Cercle du soir' });
  await expect(room.getByText('Bienvenue à tous')).toBeVisible();
  let uploads = 0;
  await page.route('**/api/asrar-chat', (route) => {
    if (route.request().postData()?.includes('"upload.sign"')) uploads++;
    return route.fallback();
  });
  const pdf = { name: 'cours.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4\n%%EOF') };
  const input = room.locator('input[type=file][accept^=".pdf"]');
  await input.setInputFiles(pdf);
  const confirm = page.getByRole('dialog', { name: 'Envoyer le document ?' });
  await expect(confirm).toContainText('cours.pdf');
  await page.screenshot({ path: test.info().outputPath('features-confirmation-document.png') });
  await confirm.getByRole('button', { name: 'Annuler' }).click();
  await expect(confirm).toHaveCount(0);
  await expect(room.locator('.ac-msg.pending')).toHaveCount(0);
  expect(uploads).toBe(0);
  // Le même fichier peut être choisi à nouveau, puis envoyé après confirmation.
  await input.setInputFiles(pdf);
  await page.getByRole('dialog', { name: 'Envoyer le document ?' }).getByRole('button', { name: 'Envoyer' }).click();
  await expect.poll(() => uploads).toBeGreaterThan(0);
  await context.close();
});
