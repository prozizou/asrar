import { test, expect } from './fixtures';
import fs from 'fs';
import path from 'path';

const png = fs.readFileSync(path.join(__dirname, '..', '..', 'public', 'assets', 'apple-touch-icon.png'));
const file = (i: number) => ({ name: `p${i}.png`, mimeType: 'image/png', buffer: png });

test('fiche produit : 1 à 5 photos, prix FCFA', async ({ page, login }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await login('seller'); await page.goto('/boutique');
  await page.getByRole('button', { name: /Ajouter un produit/ }).click();
  const sheet = page.getByRole('dialog', { name: 'Ajouter un produit' });
  await expect(sheet).toBeVisible();
  await expect(sheet.getByRole('button', { name: 'Retour' })).toHaveCount(1);
  await expect(sheet.getByRole('button', { name: 'Fermer' })).toHaveCount(0);
  await expect(sheet.getByText('0/5')).toBeVisible();
  await sheet.getByLabel('Nom du produit *').fill('Encens');
  await sheet.locator('#product-price').fill('25000');
  await expect(sheet.locator('#product-price')).toHaveValue('25 000');
  await sheet.locator('select').selectOption({ index: 1 });
  await sheet.getByLabel('Description *').fill('Un encens.');
  // 0 photo : refusé.
  await sheet.getByRole('button', { name: 'Ajouter le produit' }).click();
  await expect(page.getByText('Ajoutez au moins 1 photo du produit.')).toBeVisible();
  // 1 photo : principale d'office.
  await sheet.locator('input[type=file]').setInputFiles([file(1)]);
  await expect(sheet.getByText('1/5')).toBeVisible();
  await expect(sheet.locator('.bq-photo-badge')).toHaveCount(1);
  // 6 photos de plus : seules 4 entrent.
  await sheet.locator('input[type=file]').setInputFiles([2, 3, 4, 5, 6, 7].map(file));
  await expect(sheet.getByText('5/5')).toBeVisible();
  await expect(sheet.locator('.bq-photo')).toHaveCount(5);
  await expect(sheet.getByRole('button', { name: 'Ajouter une photo' })).toHaveCount(0);
  await sheet.getByRole('button', { name: 'Photo 3 : définir comme principale' }).click();
  await sheet.getByRole('button', { name: 'Supprimer la photo 2' }).click();
  await expect(sheet.getByText('4/5')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  const btn = (await sheet.getByRole('button', { name: 'Ajouter le produit' }).boundingBox())!;
  expect(btn.y + btn.height).toBeGreaterThan(780);
});
