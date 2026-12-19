// lib/pushGate.js — Décision PURE : faut-il afficher la demande de
// notifications (components/PushPermissionBanner.js), et peut-on la fermer ?
//
//   'required' — l'autorisation n'est PAS accordée (jamais demandée ou
//                refusée) : fenêtre impossible à fermer, l'app reste
//                inaccessible tant que les notifications ne sont pas autorisées
//                (demande du propriétaire, décembre 2026 : sans elles,
//                l'utilisateur ne voit ni activations, ni messages, ni rappels).
//   'optional' — autorisation accordée mais appareil pas encore abonné (réseau,
//                notifications coupées dans Mon compte…) : l'utilisateur n'y
//                peut rien de plus, la fenêtre se ferme et revient le lendemain.
//   'none'     — abonné, non pris en charge, ou état encore inconnu.

/**
 * @param {{ state: string|null, permission: string, snoozed: boolean }} input
 * @returns {'required'|'optional'|'none'}
 */
export function pushGateMode({ state, permission, snoozed }) {
  if (state !== 'unsubscribed' && state !== 'denied') return 'none';
  if (state === 'denied' || permission !== 'granted') return 'required';
  return snoozed ? 'none' : 'optional';
}
