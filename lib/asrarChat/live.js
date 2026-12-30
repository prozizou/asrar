'use client';
// Temps réel Asrar-chat : le navigateur n'écoute que des SIGNAUX sans contenu
// (ac_signals/{cid}, ac_inbox_signals/{uid}, ac_typing/{cid}) autorisés par
// rules/database.rules.json ; le contenu est toujours relu par l'API. Si la
// connexion temps réel échoue, le sondage périodique prend le relais.
function listen(path, onValue) {
  let stopped = false, unsubscribe = null;
  (async () => {
    try {
      const [{ db }, rtdb] = await Promise.all([import('../firebase'), import('firebase/database')]);
      if (stopped) return;
      unsubscribe = rtdb.onValue(rtdb.ref(db, path), (snap) => onValue(snap.val()), () => {});
    } catch { /* sondage de secours */ }
  })();
  return () => { stopped = true; unsubscribe?.(); };
}

export function subscribeConv(cid, onChange) {
  let first = true;
  return listen('ac_signals/' + cid, () => { if (first) { first = false; return; } onChange(); });
}

export function subscribeInbox(uid, onChange) {
  let first = true;
  return listen('ac_inbox_signals/' + uid, () => { if (first) { first = false; return; } onChange(); });
}

/**
 * Bip des messages reçus : signal de boîte de réception qui porte `ring`
 * ({ cid, mid, mention? }) pour un nouveau message à faire sonner.
 */
export function subscribeRing(uid, onRing) {
  let first = true, last = '';
  return listen('ac_inbox_signals/' + uid, (value) => {
    const ring = value && value.ring;
    const id = ring ? ring.cid + '/' + ring.mid : '';
    if (first) { first = false; last = id; return; }
    if (ring && id !== last) { last = id; onRing(ring); }
  });
}

export const TYPING_MS = 6000;

/**
 * Membres en train d'écrire d'après la valeur de ac_typing/{cid}
 * ({ uid: horodatage }) : signal de moins de TYPING_MS, hors soi.
 * @param {Record<string, number> | null} value
 * @param {string} selfUid
 * @param {number} now
 * @returns {string[]}
 */
export function freshTyping(value, selfUid, now) {
  return Object.entries(value || {}).filter(([uid, at]) => uid !== selfUid && now - Number(at) < TYPING_MS).map(([uid]) => uid);
}

/** Membres en train d'écrire (horodatage de moins de 6 s), hors soi. */
export function subscribeTyping(cid, selfUid, onChange) {
  return listen('ac_typing/' + cid, (value) => onChange(freshTyping(value, selfUid, Date.now())));
}

/** Valeur brute de ac_typing/{cid} (liste des discussions : expiration côté écran). */
export function subscribeTypingRaw(cid, onValue) {
  return listen('ac_typing/' + cid, (value) => onValue(value || null));
}

/** « écrit… », « Awa écrit… », « 2 personnes écrivent… » */
export function typingLabel(names, isDm) {
  if (!names.length) return '';
  if (isDm) return 'écrit…';
  if (names.length > 1) return `${names.length} personnes écrivent…`;
  return names[0] ? `${names[0]} écrit…` : 'Quelqu’un écrit…';
}

let lastTyping = 0;
export async function sendTyping(cid, uid) {
  if (Date.now() - lastTyping < 3000) return;
  lastTyping = Date.now();
  try {
    const [{ db }, rtdb] = await Promise.all([import('../firebase'), import('firebase/database')]);
    await rtdb.set(rtdb.ref(db, `ac_typing/${cid}/${uid}`), rtdb.serverTimestamp());
  } catch { /* indicateur facultatif */ }
}
