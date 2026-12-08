import { test, expect } from './fixtures';

test('combinaisons : carte compacte, panneau, copie, favori', async ({ page, login }) => {
  await page.addInitScript(() => {
    (window as any).__copied = [];
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async (t: string) => { (window as any).__copied.push(t); } } });
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await login('premium'); await page.goto('/combinaisons');
  await page.getByLabel('Poids cible', { exact: false }).fill('644');
  await page.getByLabel('Nombre de noms', { exact: true }).selectOption('3');
  await page.getByRole('button', { name: 'Rechercher', exact: true }).click();
  const card = page.locator('.result-card').first();
  await expect(card).toBeVisible();
  await card.scrollIntoViewIfNeeded();
  // RTL/LTR
  expect(await card.locator('.rc-arabic').getAttribute('dir')).toBe('rtl');
  expect(await card.locator('.rc-arabic').evaluate((e) => getComputedStyle(e).direction)).toBe('rtl');
  expect(await card.locator('.rc-total').evaluate((e) => getComputedStyle(e).direction)).toBe('ltr');
  await expect(card.locator('.rc-total')).toContainText('644');
  // Copier depuis la carte : n'ouvre pas le panneau.
  await card.getByRole('button', { name: 'Copier la combinaison' }).click();
  await expect(card.getByRole('button', { name: 'Combinaison copiée' })).toBeVisible();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  const copied1 = await page.evaluate(() => (window as any).__copied[0]);
  expect(copied1).toMatch(/= 644$/);
  // Favori
  await card.getByRole('button', { name: 'Ajouter aux favoris' }).click();
  await expect(card.getByRole('button', { name: 'Retirer des favoris' })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  const favs = await page.evaluate(() => JSON.parse(localStorage.getItem('cc_favorites') || '[]'));
  expect(favs).toHaveLength(1);
  await page.reload();
  // Panneau
  await page.getByLabel('Poids cible', { exact: false }).fill('644');
  await page.getByLabel('Nombre de noms', { exact: true }).selectOption('3');
  await page.getByRole('button', { name: 'Rechercher', exact: true }).click();
  await expect(page.locator('.result-card').first().getByRole('button', { name: 'Retirer des favoris' })).toBeVisible();
  await page.locator('.result-card .rc-open').first().click();
  const sheet = page.getByRole('dialog', { name: 'Détail de la combinaison', exact: true });
  await expect(sheet).toBeVisible();
  await expect(sheet.locator('.cc-sheet-row')).toHaveCount(3);
  const formula = await sheet.locator('.cc-sheet-formula').textContent();
  expect(formula).toMatch(/^\d+ \+ \d+ \+ \d+ = 644$/);
  expect(await sheet.locator('.cc-sheet-formula').evaluate((e) => getComputedStyle(e).direction)).toBe('ltr');
  expect(await sheet.locator('.cc-row-ar').first().evaluate((e) => getComputedStyle(e).direction)).toBe('rtl');
  await expect(sheet.locator('.cc-sheet-total strong')).toHaveText('644');
  const bg = await sheet.locator('.cc-sheet').evaluate((e) => getComputedStyle(e).backgroundColor);
  expect(bg).toBe('rgb(28, 28, 31)');
  await expect.poll(async () => { const b = (await sheet.locator('.cc-sheet').boundingBox())!; return Math.round(b.y + b.height); }).toBe(844);
  await sheet.getByRole('button', { name: 'Copier la combinaison' }).click();
  await expect(sheet.getByRole('button', { name: 'Combinaison copiée' })).toBeVisible();
  expect(await page.evaluate(() => (window as any).__copied.at(-1))).toMatch(/= 644$/);
  // Nom → fiche → utiliser comme cible
  await sheet.locator('.cc-sheet-row').first().click();
  const nameSheet = page.getByRole('dialog', { name: 'Détail du nom' });
  await expect(nameSheet).toBeVisible();
  await nameSheet.getByRole('button', { name: /comme cible/ }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});
