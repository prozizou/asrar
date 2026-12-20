// lib/pwaMigration.js — Passage de l'ancienne application Android (APK) à
// l'application Web installée (PWA). Logique pure, testable.
//
// Parcours enchaîné (components/ApkRetiredGate.js puis la page
// d'installation, servie aussi à l'adresse courte /installer) :
//   1. installer la PWA depuis Chrome ;
//   2. désinstaller l'APK ;
//   3. confirmer que la nouvelle application est sur le téléphone.

export const SITE_ORIGIN = 'https://www.asrarpro.com';
export const INSTALLER_PATH = '/decouvrir/installer';
export const APK_PACKAGE = 'com.Asrar';

/**
 * Adresse à TAPER dans Chrome depuis l'APK. Tant que l'APK est installé,
 * Android lui confie tout lien vers www.asrarpro.com (App Links vérifiés),
 * y compris après une redirection (http → https, asrarpro.com → www) :
 * essayé sur téléphone, le navigateur s'ouvre puis l'APK revient aussitôt.
 * Une adresse tapée dans Chrome reste dans Chrome : la page y est servie
 * telle quelle, sans redirection (réécriture, next.config.mjs).
 */
export const SHORT_PATH = '/installer';
export const SHORT_ADDRESS = 'www.asrarpro.com' + SHORT_PATH;

/**
 * Passerelle en un appui (components/ApkRetiredGate.js) : l'APK ne réclame
 * que www.asrarpro.com (AndroidManifest.xml, App Links). Un lien vers
 * l'adresse SANS « www » quitte donc l'APK et reste dans le navigateur
 * (Capacitor confie à Android tout lien hors de son hôte). Cette page relais
 * fait désinstaller l'APK D'ABORD, puis ouvre www.asrarpro.com/installer —
 * qui reste alors dans Chrome. Toutes les autres adresses de asrarpro.com
 * renvoient vers www (next.config.mjs).
 */
export const BRIDGE_HOST = 'asrarpro.com';
export const BRIDGE_PATH = '/decouvrir/passer-au-web';
export const BRIDGE_URL = 'https://' + BRIDGE_HOST + BRIDGE_PATH;
/** Petit fichier lu depuis l'APK pour savoir si la passerelle répond (sans redirection vers www). */
export const BRIDGE_PROBE_URL = 'https://' + BRIDGE_HOST + '/apk-bridge.json';
export const INSTALLER_URL = SITE_ORIGIN + SHORT_PATH;

/**
 * La passerelle est-elle en service ? Tant que Vercel redirige asrarpro.com
 * vers www, la requête aboutit sur www (url finale) : on garde alors l'ancien
 * parcours (copier l'adresse), sans quoi l'APK se rouvrirait aussitôt.
 */
export function bridgeReady(finalUrl, ok) {
  try {
    return !!ok && new URL(finalUrl).host === BRIDGE_HOST;
  } catch {
    return false;
  }
}

/**
 * Fiche de l'APK dans le Play Store (bouton « Désinstaller »), ouverte
 * depuis l'APK lui-même (Capacitor confie market:// à Android).
 */
export function marketUrl() {
  return 'market://details?id=' + APK_PACKAGE;
}

/**
 * Vérifie, depuis Chrome, que l'APK est désinstallé : s'il est encore là,
 * Android l'ouvre (son écran rappelle de le désinstaller) ; sinon Chrome
 * charge `fallbackUrl`, qui confirme la désinstallation.
 */
export function apkCheckIntent(fallbackUrl) {
  return 'intent://open#Intent;scheme=asrarpro;package=' + APK_PACKAGE
    + ';S.browser_fallback_url=' + encodeURIComponent(fallbackUrl) + ';end';
}

/**
 * Page de l'APK dans l'application Play Store, qui propose « Désinstaller ».
 * Aucun site ne peut désinstaller une application lui-même : Android exige
 * toujours la confirmation de l'utilisateur. Tant que la fiche existe sur le
 * Play Store, c'est le chemin le plus court (deux appuis) ; sans elle, les
 * indications manuelles restent affichées.
 */
export function playStoreUninstallIntent() {
  return 'intent://details?id=' + APK_PACKAGE + '#Intent;scheme=market;package=com.android.vending;S.browser_fallback_url='
    + encodeURIComponent('https://play.google.com/store/apps/details?id=' + APK_PACKAGE) + ';end';
}

/** Navigateur Android (pas l'APK). */
export function isAndroidUa(ua) {
  return /android/i.test(String(ua || ''));
}

/** Étape active (1, 2 ou 3) selon ce qui est fait. */
export function currentStep({ installed, apkRemoved, android }) {
  if (!installed) return 1;
  if (android && !apkRemoved) return 2;
  return 3;
}
