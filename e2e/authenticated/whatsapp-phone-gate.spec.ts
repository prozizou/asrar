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
  // La vérification sur WhatsApp est réservée à l'administration.
  await expect(page.getByText('Vérifier ce numéro sur WhatsApp')).toHaveCount(0);
  await save.click();
  await expect(page.getByRole('heading', { name: 'Votre numéro WhatsApp' })).toHaveCount(0);

  const saved = (await app().database().ref('user_contacts/fixture-nophone').once('value')).val();
  expect(saved).toMatchObject({ phone: '+221771234567', email: 'nophone@asrar.test', waLink: 'https://wa.me/221771234567' });

  await page.reload();
  await expect(page.getByRole('heading', { name: 'Votre numéro WhatsApp' })).toHaveCount(0);

  // L'administration révoque le numéro (admin-asrar-pro, contacts_revoke) :
  // à la prochaine ouverture, un nouveau numéro est exigé, pas le même.
  await app().database().ref('user_contacts/fixture-nophone').set({ uid: 'fixture-nophone', email: 'nophone@asrar.test', createdAt: saved.createdAt,
    previousPhone: '+221771234567', revoked: { phone: '+221771234567', at: Date.now(), by: 'admin@asrar.test' } });
  // Pendant 6 h, un numéro confirmé n'est pas revérifié à l'ouverture
  // (lib/whatsappContactCache.js) ; délai écoulé simulé.
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Votre numéro WhatsApp' })).toHaveCount(0);
  await page.evaluate(() => localStorage.setItem('asrar_wa_checked:fixture-nophone', String(Date.now() - 7 * 3600 * 1000)));
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Votre numéro WhatsApp' })).toBeVisible();
  await expect(page.getByRole('alert').filter({ hasText: 'il a été retiré' })).toBeVisible();
  await page.getByLabel('Indicatif du pays').selectOption('SN');
  await input.fill('77 123 45 67');
  await save.click();
  await expect(page.getByText('Ce numéro a été refusé par l’administration')).toBeVisible();
  // Côte d'Ivoire : 10 chiffres, le 0 fait partie du numéro (retour
  // utilisateurs du 29/12/2026 : ce numéro était refusé).
  await page.getByLabel('Indicatif du pays').selectOption('CI');
  await input.fill('07 07 99 89 88');
  await expect(page.getByText('Numéro reconnu : +225 07 07 99 8988')).toBeVisible();
  await page.screenshot({ path: '/tmp/claude-0/s/882462427185/scratchpad/wa-ci.png' });
  await save.click();
  await expect(page.getByRole('heading', { name: 'Votre numéro WhatsApp' })).toHaveCount(0);
  expect((await app().database().ref('user_contacts/fixture-nophone').once('value')).val()).toMatchObject({ phone: '+2250707998988', previousPhone: '+221771234567' });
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
