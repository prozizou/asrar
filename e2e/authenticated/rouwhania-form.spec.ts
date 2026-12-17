import { test, expect } from './fixtures';
const long = 'اللَّهُ لَا إِلَٰهَ إِلَّا هُوَ الْحَيُّ الْقَيُّومُ لَا تَأْخُذُهُ سِنَةٌ وَلَا نَوْمٌ لَهُ مَا فِي السَّمَاوَاتِ وَمَا فِي الْأَرْضِ مَنْ ذَا الَّذِي يَشْفَعُ عِنْدَهُ إِلَّا بِإِذْنِهِ';
const verses = [
  { id: 'v1', key: 'Al-Baqara 2:255', verset: long },
  ...Array.from({ length: 12 }, (_, i) => ({ id: 'v' + (i + 2), key: i % 2 ? '' : 'Sourate ' + (i + 2), verset: 'إِلَّا هُوَ الرَّحْمَٰنُ الرَّحِيمُ ' + i })),
];

for (const vp of [{ width: 390, height: 844 }, { width: 320, height: 420 }]) {
  test(`rouwhanes ${vp.width}x${vp.height}`, async ({ page, login }) => {
    await page.addInitScript((data) => localStorage.setItem('rouwhania_verses_cache', JSON.stringify({ data, timestamp: Date.now() })), verses);
    await page.setViewportSize(vp);
    await login('premium'); await page.goto('/rouwhania');
    const field = page.getByRole('textbox', { name: 'Nom ou verset' });
    await expect(field).toHaveValue('محمد');
    expect(await field.evaluate((e) => [getComputedStyle(e).direction, getComputedStyle(e).textAlign])).toEqual(['rtl', 'right']);
    await expect(page.getByRole('link', { name: 'Retour' })).toBeVisible();
    await field.fill('إِلَّا');
    const list = page.getByRole('listbox', { name: 'Versets suggérés' });
    await expect(list).toBeVisible();
    await expect(list.getByRole('option')).toHaveCount(13);
    const first = list.locator('.rw-suggestion-text').first();
    const lh = parseFloat(await first.evaluate((e) => getComputedStyle(e).lineHeight));
    expect((await first.boundingBox())!.height).toBeLessThanOrEqual(lh * 2 + 2);
    await expect(list.locator('.rw-suggestion-ref').first()).toHaveText('Al-Baqara 2:255');
    const btn = page.getByRole('button', { name: 'Afficher les Rouwhanes' });
    const lb = (await list.boundingBox())!, bb = (await btn.boundingBox())!;
    expect(lb.y + lb.height).toBeLessThanOrEqual(bb.y);
    await btn.scrollIntoViewIfNeeded();
    const bb2 = (await btn.boundingBox())!;
    expect(bb2.y + bb2.height).toBeLessThanOrEqual(vp.height);
    const hit = await page.evaluate(([x, y]) => (document.elementFromPoint(x, y) as HTMLElement)?.closest('button')?.textContent, [bb2.x + bb2.width / 2, bb2.y + bb2.height / 2]);
    expect(hit).toContain('Afficher les Rouwhanes');
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await list.getByRole('option').first().click();
    await expect(list).toHaveCount(0);
    await expect(field).toHaveValue(long);
    const fh = (await field.boundingBox())!.height;
    expect(fh).toBeGreaterThan(70); // champ agrandi
    await btn.click();
    await expect(page.locator('#rw-angels')).toBeVisible();
    const card = (await page.locator('.rw-form-card').boundingBox())!;
    expect(card.width).toBeGreaterThan(vp.width - 40);
  });
}

// Jinn à gauche, rouwhane équivalent à droite (mêmes lettres, « ش » au lieu
// de « ائيل »), sans débordement même sur petit écran.
for (const width of [390, 320]) {
  test(`rouwhanes et jinns côte à côte ${width}px`, async ({ page, login }) => {
    await page.addInitScript((data) => localStorage.setItem('rouwhania_verses_cache', JSON.stringify({ data, timestamp: Date.now() })), verses);
    await page.setViewportSize({ width, height: 844 });
    await login('premium'); await page.goto('/rouwhania');
    await page.getByRole('button', { name: 'Afficher les Rouwhanes' }).click();
    const card = page.locator('#rw-angels');
    await expect(card.getByRole('heading', { name: 'Les noms des rouwhanes et des jinns' })).toBeVisible();
    const rows = card.locator('.angel-pair');
    expect(await rows.count()).toBeGreaterThan(0);
    for (const row of await rows.all()) {
      const [jinn, angel] = await row.locator('.angel-pair-col .angel-arabic').allTextContents();
      expect(angel.endsWith('ائيل')).toBe(true);
      expect(jinn).toBe(angel.slice(0, -4) + 'ش');
      const jinnX = (await row.locator('.angel-pair-jinn').boundingBox())!.x;
      const angelX = (await row.locator('.angel-pair-angel').boundingBox())!.x;
      expect(jinnX).toBeLessThan(angelX);
    }
    await expect(card.locator('.angel-pair-jinn .angel-transcript').first()).toHaveText(/-choun$/);
    await expect(card.locator('.angel-pair-angel .angel-transcript').first()).toHaveText(/-ilou$/);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await card.scrollIntoViewIfNeeded();
    await card.screenshot({ path: test.info().outputPath(`rouwhanes-jinns-${width}.png`) });
  });
}
