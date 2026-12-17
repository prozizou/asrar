// Vérifie les critères d'installabilité PWA (bannière « Installer
// l'application ») décrits en tête de public/sw.js : manifeste servi, service
// worker enregistré, gestionnaire 'fetch' présent — sans ces trois éléments,
// certains navigateurs proposent silencieusement de ne PAS afficher la
// bannière d'installation, une régression qu'aucun test unitaire ne peut
// détecter (public/sw.js n'est pas exécuté par vitest, c'est un script de
// navigateur).
import { test, expect } from '@playwright/test';

test.describe('PWA — installabilité', () => {
  test('le manifeste est servi avec les champs requis', async ({ request }) => {
    const res = await request.get('/manifest.json');
    expect(res.status()).toBe(200);
    const manifest = await res.json();
    expect(manifest.name).toBeTruthy();
    expect(manifest.start_url).toBe('/');
    expect(manifest.display).toBe('standalone');
    expect(Array.isArray(manifest.icons) && manifest.icons.length).toBeTruthy();
  });

  test('le service worker s’enregistre sur une page réelle', async ({ page }) => {
    // La page d'accueil (comme toute page) affiche le LoginScreen pour un
    // visiteur anonyme (voir e2e/auth-gate.spec.ts) — sans importance ici :
    // PwaGate.js enregistre le service worker pour TOUS les visiteurs,
    // connectés ou non (voir son commentaire d'en-tête).
    await page.goto('/');
    // clients.claim() déclenche le rechargement initial de PwaGate. Chaque
    // tentative relit l'enregistrement dans le document courant.
    await expect.poll(async () => {
      try {
        return await page.evaluate(async () => {
          const reg = await navigator.serviceWorker.getRegistration();
          return reg?.active?.scriptURL ?? '';
        });
      } catch (error) {
        if (error instanceof Error && error.message.includes('Execution context was destroyed')) return '';
        throw error;
      }
    }, { timeout: 10000 }).toContain('/sw.js');
  });

  test('sw.js répond et déclare une version', async ({ request }) => {
    const res = await request.get('/sw.js');
    expect(res.status()).toBe(200);
    const body = await res.text();
    expect(body).toMatch(/const SW_VERSION = 'v[\d.]+'/);
  });
});

// Fin de l'APK Android (components/ApkRetiredGate.js) : l'application installée
// charge ce site et y reste bloquée sur le parcours enchaîné vers la version
// Web (lib/pwaMigration.js) ; le site lui-même n'est jamais concerné.
test.describe('APK Android retiré', () => {
  test('l’application Android affiche un écran non fermable : adresse à copier, puis désinstaller', async ({ page, context }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await page.addInitScript(() => {
      (window as any).androidBridge = { postMessage: () => {} };
      (window as any).Capacitor = { isNativePlatform: () => true, getPlatform: () => 'android', isPluginAvailable: () => false };
    });
    await page.goto('/');
    const gate = page.getByRole('alertdialog', { name: 'ASRAR PRO passe sur le Web' });
    await expect(gate).toBeVisible();
    await expect(gate).toContainText('www.asrarpro.com/installer');
    // Aucun lien vers le site (il rouvrirait l'APK) : seulement la copie.
    await expect(gate.locator('a[href*="asrarpro.com"]')).toHaveCount(0);
    await gate.getByRole('button', { name: 'Étape 1 : copier l’adresse' }).click();
    await expect(gate.getByRole('button', { name: 'Adresse copiée : ouvrez Chrome' })).toBeVisible();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe('www.asrarpro.com/installer');
    await expect(gate.getByRole('link', { name: 'Étape 2 : désinstaller' })).toHaveAttribute('href', 'market://details?id=com.Asrar');
    await page.keyboard.press('Escape');
    await expect(gate).toBeVisible();
  });

  test('le site dans un navigateur n’affiche pas cet écran', async ({ page }) => {
    await page.goto('/');
    await page.waitForLoadState('networkidle');
    await expect(page.getByRole('alertdialog', { name: 'ASRAR PRO passe sur le Web' })).toHaveCount(0);
  });
});

test.describe('Installation enchaînée (/decouvrir/installer)', () => {
  test('Android : installer, désinstaller l’APK puis confirmation', async ({ browser, baseURL }) => {
    const context = await browser.newContext({ baseURL, userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/129.0 Mobile Safari/537.36', viewport: { width: 412, height: 860 } });
    const page = await context.newPage();
    await page.goto('/decouvrir/installer?depuis=apk');
    await expect(page.getByRole('heading', { level: 1, name: 'Installer ASRAR PRO' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Se connecter' })).toHaveCount(0);
    await page.getByRole('button', { name: 'C’est fait' }).click();
    await expect(page.getByText('Application installée.')).toBeVisible();
    await expect(page.getByRole('link', { name: 'Désinstaller l’ancienne application' })).toHaveAttribute('href', /^intent:\/\/details\?id=com\.Asrar#Intent;scheme=market;package=com\.android\.vending;/);
    const check = page.getByRole('link', { name: 'C’est fait, vérifier' });
    await expect(check).toHaveAttribute('href', /^intent:\/\/open#Intent;scheme=asrarpro;package=com\.Asrar;S\.browser_fallback_url=.*apk%3Dsupprimee;end$/);
    // Repli de l'intent quand l'APK n'est plus installé.
    await page.goto('/decouvrir/installer?apk=supprimee');
    await expect(page.getByText('Ancienne application désinstallée.')).toBeVisible();
    await expect(page.getByRole('status')).toContainText('ASRAR PRO est installée sur votre téléphone.');
    await context.close();
  });

  test('l’adresse courte affiche la page d’installation sans redirection', async ({ page, request }) => {
    const response = await request.get('/installer', { maxRedirects: 0 });
    expect(response.status()).toBe(200);
    await page.goto('/installer');
    await expect(page).toHaveURL(/\/installer$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Installer ASRAR PRO' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Se connecter' })).toHaveCount(0);
  });

  test('ordinateur : pas d’étape de désinstallation', async ({ page }) => {
    await page.goto('/decouvrir/installer');
    await page.getByRole('button', { name: 'C’est fait' }).click();
    await expect(page.getByRole('heading', { name: 'Étape 2 : C’est prêt' })).toBeVisible();
    await expect(page.getByRole('status')).toContainText('ASRAR PRO est installée sur votre appareil.');
    await expect(page.getByText('Désinstaller l’ancienne application')).toHaveCount(0);
  });
});
