// lib/apiRetry.js — Règle de nouvelle tentative de lib/api.js (logique pure,
// testée dans lib/apiRetry.test.js).

// Une seule nouvelle tentative, sur les appels SANS EFFET de bord (lectures ou
// enregistrements idempotents), quand le réseau a coupé la requête ou rendu
// un corps illisible : le diagnostic de décembre 2026 montrait ces échecs
// groupés au démarrage de l'app (reprise du réseau mobile), puis plus rien.
export const RETRY_DELAY_MS = 700;
const SAFE_ACTIONS = {
  'check-access': null, // toutes ses actions sont des lectures
  'push-fcm-register': ['register'],
  'push-subscribe': ['subscribe'],
  notifications: ['badge', 'list'],
};
export function isRetrySafe(path, payload = {}) {
  if (!(path in SAFE_ACTIONS)) return false;
  const actions = SAFE_ACTIONS[path];
  return actions === null || actions.includes(payload.action);
}
export function isTransientFailure(error) {
  return !!error && !error.timeout && (error.status === 0 || error.invalidResponse === true);
}
