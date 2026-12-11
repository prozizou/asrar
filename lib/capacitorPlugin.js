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
