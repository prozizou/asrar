// lib/serverTimingParse.js — Lecture de l'en-tête Server-Timing
// (« app;dur=120, auth;dur=40, cold;dur=900 ») → { app: 120, auth: 40, cold: 900 }.
// Seules les durées des noms connus sont retenues.
const NAMES = ['app', 'auth', 'cold'];
export function parseServerTiming(header) {
  const out = {};
  for (const part of String(header || '').split(',').slice(0, 10)) {
    const [name, ...params] = part.trim().split(';');
    if (!NAMES.includes(name)) continue;
    const dur = params.map((p) => p.trim().match(/^dur=(\d+(?:\.\d+)?)$/)).find(Boolean);
    if (dur) out[name] = Math.min(3600000, Math.round(Number(dur[1])));
  }
  return out;
}
