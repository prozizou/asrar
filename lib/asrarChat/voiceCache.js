// Cache persistant des messages vocaux d'Asrar Chat.
//
// Avant : les vocaux téléchargés n'étaient gardés qu'en mémoire (Map du
// module VoiceNote) — perdus à chaque rechargement de la WebView / retour
// dans l'application, d'où un nouveau téléchargement à chaque visite.
// Ici : Cache Storage, clé = identifiant du message (unique, immuable — un
// vocal n'est jamais modifié), avec la durée et la forme d'onde en en-têtes
// pour un affichage immédiat. Le service worker (public/sw.js) épargne les
// caches « asrar-voice-* » lors de ses purges de mise à jour.
//
// Toutes les fonctions échouent en silence : sans Cache Storage (navigation
// privée, stockage plein…), on retombe sur le téléchargement habituel.

export const VOICE_CACHE = 'asrar-voice-v1';
export const VOICE_CACHE_MAX = 150; // vocaux conservés au plus (les plus anciens sortent)

const keyFor = (id) => new URL(`/__asrar-voice/${encodeURIComponent(id)}`, typeof location !== 'undefined' ? location.origin : 'http://localhost').href;
const open = () => (typeof caches === 'undefined' ? Promise.reject(new Error('no-cache')) : caches.open(VOICE_CACHE));

/** → { blob, duration?, peaks? } ou null. */
export async function readVoice(id) {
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

/** Enregistre (ou met à jour la durée / forme d'onde d') un vocal téléchargé. */
export async function saveVoice(id, blob, meta = {}) {
  try {
    const cache = await open();
    const headers = { 'content-type': blob.type || 'application/octet-stream' };
    if (Number.isFinite(meta.duration) && meta.duration > 0) headers['x-duration'] = String(meta.duration);
    if (Array.isArray(meta.peaks) && meta.peaks.length) headers['x-peaks'] = JSON.stringify(meta.peaks.map((p) => Math.round(p * 1000) / 1000));
    await cache.put(keyFor(id), new Response(blob, { headers }));
    const keys = await cache.keys();
    const extra = keys.length - VOICE_CACHE_MAX;
    for (let i = 0; i < extra; i++) await cache.delete(keys[i]);
  } catch {
    /* stockage indisponible ou plein — silencieux */
  }
}

/** Oublie un vocal (fichier illisible : « Réessayer » le retélécharge). */
export async function deleteVoice(id) {
  try { await (await open()).delete(keyFor(id)); } catch { /* silencieux */ }
}
