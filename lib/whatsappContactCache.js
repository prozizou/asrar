'use client';
// Numéro WhatsApp du compte (format international), mis en cache par
// components/WhatsAppPhoneGate.tsx après vérification serveur : les
// formulaires qui demandent un numéro (ex. rejoindre un zikr collectif) le
// reprennent au lieu de le faire saisir une seconde fois.
const cacheKey = (uid) => 'asrar_wa_contact:' + uid;

/** @param {string} uid @returns {string} */
export function readWhatsAppContact(uid) {
  if (!uid) return '';
  try { return localStorage.getItem(cacheKey(uid)) || ''; } catch { return ''; }
}

/** @param {string} uid @param {string|null} phone */
export function writeWhatsAppContact(uid, phone) {
  if (!uid) return;
  try {
    if (phone) localStorage.setItem(cacheKey(uid), phone);
    else localStorage.removeItem(cacheKey(uid));
  } catch {}
}

// Dernière vérification serveur du numéro (contact-get). Diagnostic du
// 26/12/2026 : contact-get partait à CHAQUE ouverture, en même temps que
// check-access, notifications et push-subscribe (1 à 5 s groupées en 3G).
// Un numéro déjà confirmé n'est revérifié qu'une fois toutes les 6 h
// (retrait par l'administration pris en compte dans ce délai).
export const CONTACT_RECHECK_MS = 6 * 3600 * 1000;
const checkedKey = (uid) => 'asrar_wa_checked:' + uid;

/** Vrai si le numéro en cache doit être revérifié auprès du serveur. */
export function contactNeedsCheck(uid, now = Date.now()) {
  if (!uid || !readWhatsAppContact(uid)) return true;
  let at = 0;
  try { at = Number(localStorage.getItem(checkedKey(uid))) || 0; } catch {}
  return !(at > 0 && at <= now && now - at < CONTACT_RECHECK_MS);
}

/** @param {string} uid */
export function markContactChecked(uid, now = Date.now()) {
  if (!uid) return;
  try { localStorage.setItem(checkedKey(uid), String(now)); } catch {}
}
