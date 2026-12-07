// lib/storeRedirect.js — Lien vers l'application Android (facultative).
//
// Le site s'utilise sur tous les appareils, Android compris. Sur un navigateur
// Android, le menu propose en plus d'ouvrir l'application (si elle est
// installée) ou sa page Google Play.

export const PLAY_STORE_URL = 'https://play.google.com/store/apps/details?id=com.Asrar';

/** Navigateur Android (pas l'application elle-même). */
export function isAndroidBrowser({ native = false, ua = '' } = {}) {
  return !native && /android/i.test(String(ua));
}

// Ouvre l'application si elle est installée, sinon Google Play (geste utilisateur requis).
export function openAppIntent() {
  return 'intent://open#Intent;scheme=asrarpro;package=com.Asrar;S.browser_fallback_url='
    + encodeURIComponent(PLAY_STORE_URL) + ';end';
}
