// lib/resourceTiming.js — Mesure réseau précise d'un appel API, fournie par le
// navigateur (Resource Timing), pour les diagnostics de lenteur. Diagnostic du
// 29/12/2026 : le serveur répondait en 30 à 100 ms (Server-Timing) mais les
// membres attendaient 1 à 5,6 s — réseau ou téléphone trop occupé pour
// traiter la réponse ? Ces durées tranchent :
//   netQueue    attente avant l'envoi (file du navigateur, DNS, connexion)
//   netConnect  ouverture de la connexion TCP + TLS (0 si réutilisée)
//   netWait     envoi → premier octet de la réponse (réseau aller-retour + serveur)
//   netDownload réception du corps de la réponse
//   lag         réponse déjà reçue mais traitée en retard par la page
//               (fil principal occupé : calcul, affichage)
// Uniquement des durées ; aucune adresse ni contenu.

const ms = (n) => Math.max(0, Math.round(n));

/**
 * @param {{ startTime: number, connectStart?: number, connectEnd?: number, requestStart?: number,
 *   responseStart?: number, responseEnd?: number } | null | undefined} entry
 * @param {number} [handledAt] performance.now() quand la page a reçu les en-têtes
 */
export function networkTimings(entry, handledAt) {
  if (!entry || !(entry.responseStart > 0) || !(entry.requestStart > 0)) return {};
  const out = {
    netQueue: ms(entry.requestStart - entry.startTime),
    netConnect: entry.connectEnd > entry.connectStart ? ms(entry.connectEnd - entry.connectStart) : 0,
    netWait: ms(entry.responseStart - entry.requestStart),
  };
  if (entry.responseEnd >= entry.responseStart) out.netDownload = ms(entry.responseEnd - entry.responseStart);
  if (Number.isFinite(handledAt)) out.lag = ms(handledAt - entry.responseStart);
  return out;
}

/** Dernière entrée Resource Timing de `url` commencée après `since`. */
export function findResourceEntry(url, since) {
  try {
    if (typeof performance === 'undefined' || typeof performance.getEntriesByName !== 'function') return null;
    const entries = performance.getEntriesByName(new URL(url, location.href).href, 'resource');
    for (let i = entries.length - 1; i >= 0; i--) if (entries[i].startTime >= since - 1) return entries[i];
  } catch { /* mesure facultative */ }
  return null;
}

// Tampon plein (250 entrées par défaut sur une longue session) : plus aucune
// mesure. On le vide ; aucune autre partie de l'app ne relit ces entrées.
if (typeof performance !== 'undefined' && typeof performance.addEventListener === 'function') {
  try { performance.addEventListener('resourcetimingbufferfull', () => performance.clearResourceTimings()); } catch { /* facultatif */ }
}
