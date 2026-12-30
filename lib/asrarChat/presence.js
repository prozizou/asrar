// lib/asrarChat/presence.js — Libellés de présence, comme WhatsApp :
// « en ligne », « vu il y a 5 min », « vu aujourd’hui à 14:05 », « vu hier à
// 14:05 », « vu sam. à 14:05 », « vu le 16 déc. ». Forme courte pour les
// listes : « en ligne », « il y a 5 min », « à 14:05 », « hier », « sam. »,
// « 16 déc. ». Logique PURE (tests/asrar-chat-presence.test.js).
import { isOnline } from './logic';

const DAY = 86_400_000;
const startOfDay = (t) => { const d = new Date(t); d.setHours(0, 0, 0, 0); return d.getTime(); };
const clock = (d) => d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });

/**
 * @param {number} at dernière présence (ms), 0 si inconnue
 * @param {number} [now]
 * @param {boolean} [short] forme courte (listes)
 */
export function lastSeenLabel(at, now = Date.now(), short = false) {
  if (!at) return '';
  if (isOnline(at, now)) return 'en ligne';
  const min = Math.max(1, Math.round((now - at) / 60000));
  if (min < 60) return short ? `il y a ${min} min` : `vu il y a ${min} min`;
  const d = new Date(at);
  const days = Math.round((startOfDay(now) - startOfDay(at)) / DAY);
  if (days <= 0) return short ? `à ${clock(d)}` : `vu aujourd’hui à ${clock(d)}`;
  if (days === 1) return short ? 'hier' : `vu hier à ${clock(d)}`;
  if (days < 7) {
    const wd = d.toLocaleDateString('fr-FR', { weekday: 'short' });
    return short ? wd : `vu ${wd} à ${clock(d)}`;
  }
  const date = d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', ...(new Date(now).getFullYear() !== d.getFullYear() ? { year: 'numeric' } : {}) });
  return short ? date : `vu le ${date}`;
}
