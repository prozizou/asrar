import { test, expect } from './fixtures';

// Le module Capacitor ne sert qu'à l'ancienne coquille Android (window.Capacitor
// injecté). Sur le Web, son téléchargement échouait parfois sur réseau lent
// (diagnostic du 20/12/2026) : il ne doit plus être chargé du tout.
test('le site et l’application web ne téléchargent pas Capacitor', async ({ page, login }) => {
  const hits: string[] = [];
  page.on('response', async (response) => {
    if (!response.url().includes('/_next/static/chunks/')) return;
    try { if ((await response.text()).includes('CapacitorCookies')) hits.push(response.url()); } catch {}
  });
  await login('premium');
  for (const path of ['/menu', '/planete', '/hijri']) {
    await page.goto(path);
    await page.waitForLoadState('networkidle');
  }
  expect(hits).toEqual([]);
});
