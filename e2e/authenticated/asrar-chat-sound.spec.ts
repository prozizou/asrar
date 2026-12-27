import { test, expect } from './fixtures';

// Bip quand un message arrive, application ouverte ; deux bips pour une
// mention ; réglage « Son des messages » dans le Profil.
test('bip des messages reçus, application ouverte', async ({ browser, login, postAs }) => {
  test.setTimeout(120_000);
  const handles: Record<string, string> = {};
  for (const who of ['seller', 'basic'] as const) handles[who] = (await (await postAs(who, 'asrar-chat', { action: 'me' })).json()).profile.handle;
  const { id: cid } = await (await postAs('seller', 'asrar-chat', { action: 'conv.create', type: 'group', title: 'Groupe son E2E', visibility: 'public' })).json();
  expect((await postAs('basic', 'asrar-chat', { action: 'conv.join', cid })).ok()).toBe(true);

  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  // Compte les bips (oscillateurs démarrés) sans haut-parleur.
  await context.addInitScript(() => {
    (window as any).__beeps = 0;
    const Real = window.AudioContext;
    (window as any).AudioContext = class extends Real {
      createOscillator() { const o = super.createOscillator(); const start = o.start.bind(o); o.start = (...a: any[]) => { (window as any).__beeps++; return start(...a); }; return o; }
    };
  });
  const page = await context.newPage();
  await login('basic', page);
  await page.goto('/asrar-chat');
  await expect(page.locator('#ac-conv-list')).toBeVisible();
  await page.waitForTimeout(1500); // écoute temps réel en place
  const beeps = () => page.evaluate(() => (window as any).__beeps);

  await postAs('seller', 'asrar-chat', { action: 'msg.send', cid, text: 'Bonsoir à tous' });
  await expect.poll(beeps, { timeout: 15_000 }).toBe(1);
  await page.waitForTimeout(1300);
  await postAs('seller', 'asrar-chat', { action: 'msg.send', cid, text: 'Une question pour @' + handles.basic });
  await expect.poll(beeps, { timeout: 15_000 }).toBe(3); // mention : deux bips

  // Son coupé dans le Profil : plus de bip.
  await page.getByRole('navigation', { name: 'Asrar-chat' }).getByRole('button', { name: 'Profil' }).click();
  const sw = page.getByRole('switch', { name: /Son des messages/ });
  await expect(sw).toHaveAttribute('aria-checked', 'true');
  await sw.click();
  await expect(sw).toHaveAttribute('aria-checked', 'false');
  await page.waitForTimeout(400);
  await page.screenshot({ path: '/tmp/claude-0/s/882462427185/scratchpad/chat-son-reglage.png' });
  await page.waitForTimeout(1300);
  await postAs('seller', 'asrar-chat', { action: 'msg.send', cid, text: 'Encore un message' });
  await page.waitForTimeout(4000);
  expect(await beeps()).toBe(3);
  await context.close();
});
