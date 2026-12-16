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
