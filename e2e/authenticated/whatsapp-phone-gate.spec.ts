import { test, expect, tokenAs } from './fixtures';
const { app } = require('../../server/grant');

// Numéro WhatsApp obligatoire après la connexion (components/WhatsAppPhoneGate.tsx).
test('sans numéro WhatsApp, l’app reste bloquée jusqu’à la saisie d’un numéro valide', async ({ page, login }) => {
  await login('nophone');
  await expect(page.getByRole('heading', { name: 'Votre numéro WhatsApp' })).toBeVisible();
  await expect(page.getByPlaceholder('Rechercher un module…')).toHaveCount(0);

  await page.getByLabel('Indicatif du pays').selectOption('SN');
  const input = page.getByLabel('Numéro WhatsApp', { exact: true });
  const save = page.getByRole('button', { name: 'Enregistrer et continuer' });
  await input.fill('77 123 45 6');
  await input.blur();
  await expect(page.getByText('Numéro invalide pour ce pays')).toBeVisible();
  await expect(save).toBeDisabled();

  await input.fill('77 123 45 67');
  await expect(page.getByText('Numéro reconnu : +221 77 123 45 67')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Vérifier ce numéro sur WhatsApp' })).toHaveAttribute('href', 'https://wa.me/221771234567');
  await save.click();
  await expect(page.getByRole('heading', { name: 'Votre numéro WhatsApp' })).toHaveCount(0);

  const saved = (await app().database().ref('user_contacts/fixture-nophone').once('value')).val();
  expect(saved).toMatchObject({ phone: '+221771234567', email: 'nophone@asrar.test', waLink: 'https://wa.me/221771234567' });

  await page.reload();
  await expect(page.getByRole('heading', { name: 'Votre numéro WhatsApp' })).toHaveCount(0);
});

test('les numéros ne sont jamais lisibles ni modifiables directement par un client', async ({ request, postAs }) => {
  const token = await tokenAs(request, 'premium');
  const url = (path: string) => `http://127.0.0.1:9000/${path}.json?ns=demo-asrar-test-default-rtdb&auth=${token}`;
  expect((await request.get(url('user_contacts'))).status()).toBe(401);
  expect((await request.get(url('user_contacts/fixture-premium'))).status()).toBe(401);
  expect((await request.put(url('user_contacts/fixture-premium/phone'), { data: '"+33600000000"' })).status()).toBe(401);
  const bad = await postAs('premium', 'account', { action: 'contact', phone: '+2217712' });
  expect(bad.status()).toBe(400);
});
