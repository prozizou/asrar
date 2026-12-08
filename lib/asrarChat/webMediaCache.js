// Cache persistant des fichiers d'Asrar Chat (vocaux, images, documents)
// dans le NAVIGATEUR — l'application Android utilise à la place le dossier
// « Asrar Pro » du téléphone (lib/asrarChat/mediaStore.js).
//
// Avant : les vocaux téléchargés n'étaient gardés qu'en mémoire (Map du
// module VoiceNote) — perdus à chaque rechargement, d'où un nouveau
// téléchargement à chaque visite. Ici : Cache Storage, clé = identifiant du
// message (unique, immuable — un fichier envoyé n'est jamais modifié), avec
// la durée et la forme d'onde des vocaux en en-têtes. Le service worker
// (public/sw.js) épargne les caches « asrar-media-* » lors de ses purges.
//
// Toutes les fonctions échouent en silence : sans Cache Storage (navigation
// privée, stockage plein…), on retombe sur le téléchargement habituel.

export const MEDIA_CACHE = 'asrar-media-v1';
export const MEDIA_CACHE_MAX = 150; // fichiers conservés au plus (les plus anciens sortent)

const keyFor = (id) => new URL(`/__asrar-media/${encodeURIComponent(id)}`, typeof location !== 'undefined' ? location.origin : 'http://localhost').href;
const open = () => (typeof caches === 'undefined' ? Promise.reject(new Error('no-cache')) : caches.open(MEDIA_CACHE));

/** → { blob, duration?, peaks? } ou null. */
export async function readCached(id) {
  try {
    const res = await (await open()).match(keyFor(id));
    if (!res) return null;
    const duration = Number(res.headers.get('x-duration')) || undefined;
    let peaks;
    try { peaks = JSON.parse(res.headers.get('x-peaks') || 'null') || undefined; } catch { peaks = undefined; }
    const blob = await res.blob();
    return blob.size ? { blob, duration, peaks } : null;
  } catch {
    return null;
  }
}

/** Enregistre un fichier téléchargé (durée / forme d'onde pour un vocal). */
export async function saveCached(id, blob, meta = {}) {
  try {
    const cache = await open();
    const headers = { 'content-type': blob.type || 'application/octet-stream' };
    if (Number.isFinite(meta.duration) && meta.duration > 0) headers['x-duration'] = String(meta.duration);
    if (Array.isArray(meta.peaks) && meta.peaks.length) headers['x-peaks'] = JSON.stringify(meta.peaks.map((p) => Math.round(p * 1000) / 1000));
    await cache.put(keyFor(id), new Response(blob, { headers }));
    const keys = await cache.keys();
    const extra = keys.length - MEDIA_CACHE_MAX;
    for (let i = 0; i < extra; i++) await cache.delete(keys[i]);
  } catch {
    /* stockage indisponible ou plein — silencieux */
  }
}

/** Oublie un fichier (illisible : « Réessayer » le retélécharge). */
export async function deleteCached(id) {
  try { await (await open()).delete(keyFor(id)); } catch { /* silencieux */ }
}
