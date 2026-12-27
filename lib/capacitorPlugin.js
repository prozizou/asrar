// lib/capacitorPlugin.js — Un plugin Capacitor est un Proxy qui répond à TOUTE
// propriété, « then » comprise. Renvoyé tel quel par une fonction async (ou
// passé à resolve/await), il est pris pour une promesse : Capacitor rejette
// alors avec « LocalNotifications.then() is not implemented on android »
// (remonté dans les diagnostics sur /hijri et /planete). On le renvoie donc
// enveloppé dans un objet ordinaire qui délègue les méthodes utilisées.
export const LOCAL_NOTIFICATION_METHODS = ['checkPermissions', 'requestPermissions', 'createChannel', 'schedule', 'getPending', 'cancel'];

/** Objet ordinaire (non « thenable ») qui appelle `methods` sur le plugin. */
export function plainPlugin(plugin, methods) {
  return Object.fromEntries(methods.map((m) => [m, (...args) => plugin[m](...args)]));
}

/** Vraie coquille native ? La coquille Capacitor injecte `window.Capacitor`
 * avant le chargement de la page : sans lui, inutile de télécharger
 * @capacitor/core (chunk ~8 Ko). Sur le Web (PWA, navigateur) ce chargement
 * échouait parfois sur réseau lent et remontait dans les diagnostics
 * (« Ressource indisponible » sur /menu, 20/12/2026). */
export function inNativeShell() {
  try { return typeof window !== 'undefined' && !!(/** @type {any} */ (window)).Capacitor?.isNativePlatform?.(); } catch { return false; }
}
