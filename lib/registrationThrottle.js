// lib/registrationThrottle.js — Évite de réenregistrer le même appareil à
// chaque ouverture de l'application.
//
// Le diagnostic de décembre 2026 montrait /api/push-fcm-register lancé à
// CHAQUE démarrage, en même temps que /api/check-access et
// /api/notifications : trois requêtes concurrentes sur le réseau mobile au
// moment le plus chargé (1,5 à 8 s, et des échecs réseau groupés). Un même
// compte + un même jeton ne sont renvoyés qu'une fois par période ; un
// changement de compte ou de jeton réenregistre aussitôt. Logique pure
// (stockage injecté) — testée dans lib/registrationThrottle.test.js.

export const REGISTER_EVERY_MS = 24 * 3600 * 1000;

/** Clé courte et stable d'un identifiant d'appareil (jamais le jeton en clair). */
function fingerprint(value) {
  let h = 2166136261;
  const s = String(value || '');
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return (h >>> 0).toString(36) + ':' + s.length;
}

function read(storage, key) {
  try { return JSON.parse(storage.getItem(key) || 'null'); } catch { return null; }
}

/** Vrai si l'enregistrement (canal, compte, appareil) doit être (re)envoyé. */
export function shouldRegister(storage, channel, uid, deviceId, now = Date.now()) {
  if (!storage || !uid || !deviceId) return true;
  const last = read(storage, 'asrar_reg_' + channel);
  return !last || last.uid !== uid || last.device !== fingerprint(deviceId) ||
    !(now - Number(last.at) < REGISTER_EVERY_MS) || Number(last.at) > now;
}

/** À appeler après un enregistrement réussi côté serveur. */
export function markRegistered(storage, channel, uid, deviceId, now = Date.now()) {
  try { storage?.setItem('asrar_reg_' + channel, JSON.stringify({ uid, device: fingerprint(deviceId), at: now })); } catch {}
}

/** Oublie l'enregistrement (désinscription, refus des notifications). */
export function forgetRegistration(storage, channel) {
  try { storage?.removeItem('asrar_reg_' + channel); } catch {}
}
