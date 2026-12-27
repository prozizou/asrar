// lib/apiRetry.js — Règle de nouvelle tentative de lib/api.js (logique pure,
// testée dans lib/apiRetry.test.js).

// Une seule nouvelle tentative, sur les appels SANS EFFET de bord (lectures ou
// enregistrements idempotents), quand le réseau a coupé la requête ou rendu
// un corps illisible : le diagnostic de décembre 2026 montrait ces échecs
// groupés au démarrage de l'app (reprise du réseau mobile), puis plus rien.
export const RETRY_DELAY_MS = 700;
// Lectures sûres : une requête restée sans réponse (instance serverless
// bloquée au démarrage — diagnostic du 15/12/2026 : abandons à 15 s sur
// notifications) est abandonnée plus tôt puis relancée une
// fois, au lieu d'attendre 15 s pour finir en erreur.
export const SAFE_READ_TIMEOUT_MS = 8000;
const SAFE_ACTIONS = {
  'check-access': null, // toutes ses actions sont des lectures
  'push-fcm-register': ['register'],
  'push-subscribe': ['subscribe'],
  notifications: ['badge', 'list'],
  // Lecture du compte (résumé) et du numéro WhatsApp au démarrage
  // (components/WhatsAppPhoneGate.tsx) : diagnostic du 17/12/2026, coupures
  // réseau à l'ouverture de l'app.
  account: ['summary', 'contact-get'],
  // Asrar Chat : lectures (sondage des discussions, liste, profils…) et
  // accusé de lecture idempotent. Diagnostic du 27/12/2026 : coupures réseau
  // au retour dans l'app (réveil du réseau mobile) sur msg.list et conv.online.
  'asrar-chat': ['me', 'profile.get', 'block.list', 'conv.list', 'conv.get', 'conv.members', 'conv.mentionables', 'conv.requests',
    'conv.invites', 'invites.mine', 'msg.list', 'msg.read', 'msg.info', 'conv.online', 'thread.list', 'post.open', 'post.mine',
    'post.favorites', 'explore.posts', 'explore.sellers', 'explore.convs', 'explore.users', 'order.get', 'order.mine', 'order.sales'],
  // Mentions J'aime / commentaires (lecture seule).
  social: ['get'],
  // list-content : PAS ici — lib/catalogRequest.js a déjà sa propre relance.
};
// Lectures plus lourdes (pages de messages, médias signés) : nouvelle
// tentative après coupure, mais délai normal — en 3G une page de discussion
// peut dépasser SAFE_READ_TIMEOUT_MS sans que le serveur soit bloqué.
const FULL_TIMEOUT = new Set(['asrar-chat', 'social']);
export function shortTimeout(path) {
  return !FULL_TIMEOUT.has(path);
}
// Action appliquée par le serveur quand le corps n'en précise pas.
const DEFAULT_ACTIONS = { account: 'summary' };
export function isRetrySafe(path, payload = {}) {
  if (!(path in SAFE_ACTIONS)) return false;
  const actions = SAFE_ACTIONS[path];
  return actions === null || actions.includes(payload?.action || DEFAULT_ACTIONS[path]);
}
// Coupure réseau, corps illisible ou délai dépassé (ce dernier n'est réessayé
// que pour les appels sûrs, dont le délai est réduit à SAFE_READ_TIMEOUT_MS).
export function isTransientFailure(error) {
  return !!error && (error.status === 0 || error.invalidResponse === true);
}
