import { test, expect } from './fixtures';
const { app } = require('../../server/grant');

// Recherche dans les interprétations de l'écu : un mot (ex. « maladie »)
// est cherché dans toutes les maisons ; un résultat ouvre la maison, où le
// terme reste surligné.
test('géomancie : rechercher un mot dans les interprétations du thème', async ({ page, login }) => {
  const db = app().database();
  const previous = (await db.ref('theme_fondamental').once('value')).val();
  const NAMES = ['', 'Youssouf', 'Adama', 'Mahdiou', 'Idrissa', 'Ibrahima', 'Issa', 'Oumar', 'Ayyoube', 'Allahou', 'Souleymane', 'Ali', 'Nouhou', 'Housseynou', 'Younouss', 'Ousmane', 'Moussa'];
  await db.ref('theme_fondamental').set(NAMES.map((name, i) => (i ? {
    titre: `${name} (x)`,
    domaine: i % 2 ? 'La santé du consultant.' : 'Les voyages.',
    interpretation: i % 2
      ? 'Annonce une maladie passagère. La guérison viendra vite. Prudence face à la Maladie des proches.'
      : 'Un déplacement heureux. Les affaires prospèrent.',
  } : { titre: '' })));
  try {
    await page.setViewportSize({ width: 390, height: 844 });
    await login('premium'); await page.goto('/geomancie');
    await page.locator('button.btn.primary').first().click();
    await expect(page.getByRole('button', { name: 'Maison 1', exact: true })).toBeVisible({ timeout: 20_000 });

    const input = page.getByRole('searchbox', { name: 'Rechercher dans les interprétations du thème' });
    await input.fill('MALADIE');
    const results = page.locator('.ecu-search-results');
    await expect(results.locator('.ecu-search-count')).toHaveText(/\d+ occurrences dans \d+ maisons?/);
    const first = results.locator('.ecu-search-house').first();
    await expect(first).toContainText(/Maison \d+ – /);
    await expect(first.locator('mark.geo-hit').first()).toHaveText(/maladie/i);
    // Les phrases sans le terme ne sont pas reprises.
    await expect(results).not.toContainText('La guérison viendra vite');
    await page.waitForTimeout(500); // fin de l'animation d'apparition
    await page.locator('.ecu-search').screenshot({ path: test.info().outputPath('geomancie-recherche.png') });

    await first.click();
    const modal = page.getByRole('dialog', { name: 'Détail de la maison' });
    await expect(modal.locator('mark.geo-hit').first()).toBeVisible();
    await page.waitForTimeout(400);
    await page.screenshot({ path: test.info().outputPath('geomancie-recherche-maison.png') });
    await page.keyboard.press('Escape');

    await input.fill('mariage');
    await expect(results).toContainText('Aucune interprétation de ce thème ne contient « mariage ».');
    await page.getByRole('button', { name: 'Effacer la recherche' }).click();
    await expect(input).toHaveValue('');
    await expect(results).toHaveCount(0);
  } finally {
    await db.ref('theme_fondamental').set(previous);
  }
});
