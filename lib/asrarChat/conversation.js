// lib/asrarChat/conversation.js — Logique pure de l'écran de discussion
// (app/asrar-chat/ChatRoom.tsx, VoiceNote.tsx) : séparateurs de jour,
// regroupement des bulles, liens signés stables, forme d'onde, coches.

const DAY_MS = 86_400_000;

function startOfDay(at) {
  const d = new Date(at);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

/** Clé de journée locale (séparateur affiché quand elle change). */
export function dayKey(at) {
  return startOfDay(at);
}

/** « Aujourd'hui », « Hier », jour de la semaine (< 7 j), sinon date complète. */
export function dayLabel(at, now = Date.now()) {
  const days = Math.round((startOfDay(now) - startOfDay(at)) / DAY_MS);
  if (days === 0) return 'Aujourd’hui';
  if (days === 1) return 'Hier';
  const d = new Date(at);
  if (days > 1 && days < 7) {
    const w = d.toLocaleDateString('fr-FR', { weekday: 'long' });
    return w.charAt(0).toUpperCase() + w.slice(1);
  }
  const sameYear = d.getFullYear() === new Date(now).getFullYear();
  return d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', ...(sameYear ? {} : { year: 'numeric' }) });
}

/** Heure affichée dans chaque bulle (HH:MM). */
export function clockTime(at) {
  return at ? new Date(at).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }) : '';
}

// Deux messages du même auteur, le même jour et à moins de GROUP_GAP_MS
// d'intervalle forment un groupe (nom en tête, coins resserrés, pointe sur
// la première bulle).
export const GROUP_GAP_MS = 5 * 60_000;
const joins = (a, b) => !!a && !!b && a.uid === b.uid && dayKey(a.at) === dayKey(b.at) && Math.abs(b.at - a.at) < GROUP_GAP_MS;

/** Position d'un message dans son groupe : { first, last }. */
export function groupPosition(messages, i) {
  return { first: !joins(messages[i - 1], messages[i]), last: !joins(messages[i], messages[i + 1]) };
}

/** Date d'expiration (ms) d'un lien signé Cloudinary, 0 si inconnue. */
export function urlExpiresAt(url) {
  try {
    const v = Number(new URL(url).searchParams.get('expires_at'));
    return Number.isFinite(v) && v > 0 ? v * 1000 : 0;
  } catch { return 0; }
}

// Chaque relecture de la liste (signal ou sondage toutes les 10 s) renvoie
// des liens signés NEUFS : sans précaution, les images se rechargeaient et un
// vocal en cours revenait à 0:00. On garde l'ancien lien tant qu'il reste
// valable au moins MIN_URL_LIFE_MS — sauf s'il a échoué (`stale`).
export const MIN_URL_LIFE_MS = 2 * 60_000;
/** @param {any[]} prev @param {any[]} next @param {number} [now] @param {Set<string> | null} [stale] */
export function keepMediaUrls(prev, next, now = Date.now(), stale = null) {
  if (!prev?.length) return next;
  const byId = new Map(prev.map((m) => [m.id, m]));
  return next.map((m) => {
    const old = byId.get(m.id);
    if (!old?.media?.url || !m.media?.url || old.media.url === m.media.url) return m;
    const sameFile = old.media.kind === m.media.kind && old.media.bytes === m.media.bytes;
    if (!sameFile || stale?.has(old.media.url) || urlExpiresAt(old.media.url) - now < MIN_URL_LIFE_MS) return m;
    return { ...m, media: old.media };
  });
}

/** Durée d'un vocal (s) → « m:ss ». */
export function formatClock(seconds) {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
  const s = Math.round(seconds);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/**
 * Forme d'onde de remplacement (avant téléchargement, ou si le format ne se
 * décode pas) : déterministe pour un même message, valeurs entre 0,18 et 1.
 */
export function pseudoPeaks(seed, n = 36) {
  let h = 2166136261;
  for (const ch of String(seed || 'vocal')) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  const out = [];
  for (let i = 0; i < n; i++) {
    h = Math.imul(h ^ (h >>> 15), 2246822507) ^ Math.imul(h ^ (h >>> 13), 3266489909);
    const r = ((h >>> 0) % 1000) / 1000;
    // Enveloppe douce : bords plus bas, comme une voix.
    const env = 0.55 + 0.45 * Math.sin((Math.PI * (i + 0.5)) / n);
    out.push(Math.round((0.18 + 0.82 * r * env) * 100) / 100);
  }
  return out;
}

/** Forme d'onde réelle : crête par tranche, normalisée entre 0,12 et 1. */
export function peaksFromSamples(samples, n = 36) {
  if (!samples || !samples.length) return pseudoPeaks('', n);
  const size = Math.max(1, Math.floor(samples.length / n));
  const raw = [];
  for (let i = 0; i < n; i++) {
    let max = 0;
    const end = Math.min(samples.length, (i + 1) * size);
    for (let j = i * size; j < end; j++) { const v = Math.abs(samples[j]); if (v > max) max = v; }
    raw.push(max);
  }
  const top = Math.max(...raw) || 1;
  return raw.map((v) => Math.round((0.12 + 0.88 * (v / top)) * 100) / 100);
}

/**
 * Coches d'un de MES messages : 'sent' (✓, envoyé), 'partial' (✓✓ gris, lu
 * par une partie du groupe), 'read' (✓✓ colorées : lu par l'autre personne
 * ou par tout le groupe). Rien pour une chaîne (abonnés trop nombreux).
 */
export function readStatus({ m, convType, meta = {}, membersCount = 0 }) {
  if (convType === 'channel') return null;
  if (convType === 'dm') {
    const read = meta.peerReadMid ? meta.peerReadMid >= m.id : (meta.peerReadAt || 0) > m.at;
    return read ? 'read' : 'sent';
  }
  const n = Number(meta.readCount?.[m.id]) || 0;
  if (!n) return 'sent';
  return membersCount > 1 && n >= membersCount - 1 ? 'read' : 'partial';
}
