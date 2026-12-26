import { test, expect } from './fixtures';

// Liste des discussions : onglets Toutes · Privées · Groupes (· Chaînes),
// du plus récent au plus ancien, avec le nombre de discussions non lues.
test('discussions classées par onglets', async ({ browser, login, postAs }) => {
  test.setTimeout(120_000);
  const handles: Record<string, string> = {};
  for (const who of ['seller', 'basic'] as const) handles[who] = (await (await postAs(who, 'asrar-chat', { action: 'me' })).json()).profile.handle;
  const { id: gid } = await (await postAs('seller', 'asrar-chat', { action: 'conv.create', type: 'group', title: 'Groupe onglets E2E', visibility: 'public' })).json();
  const { id: chid } = await (await postAs('seller', 'asrar-chat', { action: 'conv.create', type: 'channel', title: 'Chaîne onglets E2E', visibility: 'public' })).json();
  expect((await postAs('basic', 'asrar-chat', { action: 'conv.join', cid: gid })).ok()).toBe(true);
  expect((await postAs('basic', 'asrar-chat', { action: 'conv.join', cid: chid })).ok()).toBe(true);
  const { id: dm } = await (await postAs('seller', 'asrar-chat', { action: 'conv.dm', handle: handles.basic })).json();
  expect((await postAs('seller', 'asrar-chat', { action: 'msg.send', cid: dm, text: 'Message privé onglets' })).ok()).toBe(true);
  expect((await postAs('seller', 'asrar-chat', { action: 'msg.send', cid: gid, text: 'Message de groupe onglets' })).ok()).toBe(true);

  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await context.newPage();
  await login('basic', page);
  await page.goto('/asrar-chat');
  const tabs = page.getByRole('tablist', { name: 'Type de discussion' });
  const list = page.locator('#ac-conv-list');
  await expect(tabs.getByRole('tab', { name: /Toutes/ })).toHaveAttribute('aria-selected', 'true');
  // Onglets côte à côte, à leur largeur naturelle.
  const boxes = await tabs.getByRole('tab').evaluateAll((els) => els.map((e) => e.getBoundingClientRect()).map((r) => ({ x: r.x, y: r.y, w: r.width })));
  expect(boxes.every((b) => b.y === boxes[0].y && b.w < 160)).toBe(true);
  expect(boxes.every((b) => b.x + b.w <= 390)).toBe(true);
  await expect(list.getByRole('button', { name: /Groupe onglets E2E/ })).toBeVisible();
  await expect(list.getByRole('button', { name: /Message privé onglets/ })).toBeVisible();
  // Non-lus : la discussion privée et le groupe.
  await expect(tabs.getByRole('tab', { name: /Privées/ })).toContainText('1');
  await page.screenshot({ path: '/tmp/claude-0/s/882462427185/scratchpad/chat-onglets-toutes.png' });

  await tabs.getByRole('tab', { name: /Privées/ }).click();
  await expect(list.getByRole('button', { name: /Message privé onglets/ })).toBeVisible();
  await expect(list.getByRole('button', { name: /Groupe onglets E2E/ })).toHaveCount(0);
  await expect(list.getByRole('button', { name: /Chaîne onglets E2E/ })).toHaveCount(0);

  await tabs.getByRole('tab', { name: /Groupes/ }).click();
  await expect(list.getByRole('button', { name: /Groupe onglets E2E/ })).toBeVisible();
  await expect(list.getByRole('button', { name: /Message privé onglets/ })).toHaveCount(0);
  await expect(list.getByRole('button', { name: /Chaîne onglets E2E/ })).toHaveCount(0);
  await page.screenshot({ path: '/tmp/claude-0/s/882462427185/scratchpad/chat-onglets-groupes.png' });

  await tabs.getByRole('tab', { name: /Chaînes/ }).click();
  await expect(list.getByRole('button', { name: /Chaîne onglets E2E/ })).toBeVisible();
  await expect(list.getByRole('button', { name: /Groupe onglets E2E/ })).toHaveCount(0);

  // L'onglet choisi est retenu.
  await tabs.getByRole('tab', { name: /Groupes/ }).click();
  await page.reload();
  await expect(page.getByRole('tablist', { name: 'Type de discussion' }).getByRole('tab', { name: /Groupes/ })).toHaveAttribute('aria-selected', 'true');
  await context.close();
});
