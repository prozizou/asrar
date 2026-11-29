// lib/chunkRecovery.js — Rechargement unique quand un fichier JS du site a
// disparu après un déploiement.
//
// Un utilisateur resté sur l'ancienne version demande des fichiers
// /_next/static/chunks/… qui n'existent plus après une mise en ligne :
// « Ressource indisponible » puis erreur JavaScript, et l'écran ne s'ouvre pas
// (diagnostics du 29/11 : chunk 4968… sur /planete et sur l'accueil).
// Recharger la page récupère la nouvelle version. Une seule fois par minute
// au plus, pour ne jamais boucler si le fichier manque vraiment.

const KEY = 'asrar_chunk_reload_at';
const MIN_INTERVAL_MS = 60_000;

/** Erreur de chargement d'un morceau de l'application (webpack / import dynamique). */
export function isChunkError(error) {
  if (!error) return false;
  if (error.name === 'ChunkLoadError') return true;
  return /Loading (CSS )?chunk|Failed to fetch dynamically imported module|Importing a module script failed/i.test(String(error.message || ''));
}

/** Script du site (build Next) introuvable. */
export function isAppScript(target) {
  return target?.tagName === 'SCRIPT' && /\/_next\/static\//.test(String(target.src || ''));
}

/** Recharge une fois ; renvoie true si un rechargement est lancé. */
export function reloadOnce(now = Date.now(), storage = sessionStorage, reload = () => window.location.reload()) {
  try {
    const last = Number(storage.getItem(KEY)) || 0;
    if (now - last < MIN_INTERVAL_MS) return false;
    storage.setItem(KEY, String(now));
  } catch {
    return false; // stockage indisponible : pas de garde-fou, donc pas de rechargement
  }
  reload();
  return true;
}

export function installChunkRecovery() {
  if (typeof window === 'undefined') return () => {};
  const onError = (event) => { if (isAppScript(event.target) || isChunkError(event.error)) reloadOnce(); };
  const onRejection = (event) => { if (isChunkError(event.reason)) reloadOnce(); };
  window.addEventListener('error', onError, true);
  window.addEventListener('unhandledrejection', onRejection);
  return () => {
    window.removeEventListener('error', onError, true);
    window.removeEventListener('unhandledrejection', onRejection);
  };
}
