// lib/pushDecision.js — Décision PURE « faut-il (ré)abonner l'appareil aux
// notifications push, et faut-il demander l'autorisation ? ». Isolée ici
// (aucun import, aucune API navigateur) pour être testable sans mock, et
// consommée par lib/push.js (ensurePushRegistration) au moment de la
// connexion (components/AuthProvider.js).
//
// Deux issues :
//   'register' — l'autorisation est DÉJÀ accordée : (ré)abonner en silence,
//                sans aucune invite. Refait à chaque ouverture/connexion, car
//                idempotent et indispensable pour couvrir un nouvel appareil,
//                un abonnement purgé côté serveur (server/notify.js) ou des
//                données de site effacées.
//   'skip'     — tout le reste. L'ancienne issue 'prompt' (invite automatique
//                une fois, sans geste) est retirée en décembre 2026 : la
//                demande passe par la fenêtre obligatoire au démarrage
//                (components/PushPermissionBanner.js), sur un appui.

/**
 * @param {{supported:boolean, permission:'default'|'granted'|'denied', promptedBefore:boolean}} state
 * @returns {'register'|'skip'}
 */
export function nextPushAction({ supported, permission, promptedBefore }) {
  if (!supported) return 'skip';
  if (permission === 'granted') return 'register';
  if (permission === 'denied') return 'skip';
  // permission === 'default' (jamais demandée) : plus d'invite automatique
  // sans geste. Chrome peut l'écarter ou la refuser d'office — et un refus
  // ferme désormais l'application. La demande passe par la fenêtre
  // obligatoire (components/PushPermissionBanner.js, appui sur « Activer »).
  void promptedBefore;
  return 'skip';
}
