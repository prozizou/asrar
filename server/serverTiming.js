// server/serverTiming.js — Temps passé côté serveur, renvoyé au navigateur
// dans l'en-tête standard Server-Timing (lu par lib/api.js et ajouté aux
// diagnostics de lenteur). Diagnostic du 29/12/2026 : 1,1 à 2,2 s d'attente
// même en 4G/wifi, sans pouvoir séparer réseau, démarrage à froid de la
// fonction et lectures Firebase.
//   app;dur=…   traitement complet de la requête par la fonction
//   auth;dur=…  vérification du jeton Firebase (verifyIdToken)
//   cold;dur=…  première requête de cette instance : temps écoulé depuis le
//               chargement du module (démarrage à froid)
// Aucune donnée personnelle : uniquement des durées.
const { AsyncLocalStorage } = require("node:async_hooks");

const loadedAt = Date.now();
let served = 0;
const store = new AsyncLocalStorage();

function startServerTiming(res) {
  if (!res || typeof res.setHeader !== "function" || typeof res.writeHead !== "function" || res.__serverTiming) return;
  const timing = { start: Date.now(), cold: served++ === 0, marks: {} };
  res.__serverTiming = timing;
  store.enterWith(timing);
  const writeHead = res.writeHead;
  res.writeHead = function (...args) {
    if (!res.headersSent) {
      try { res.setHeader("Server-Timing", serverTimingHeader(timing, Date.now(), loadedAt)); } catch { /* en-têtes déjà figés */ }
    }
    return writeHead.apply(this, args);
  };
}

/** Durée d'une étape de la requête en cours (ex. « auth »). */
function addServerTiming(name, ms) {
  const timing = store.getStore();
  if (timing && /^[a-z]{1,16}$/.test(name)) timing.marks[name] = (timing.marks[name] || 0) + Math.max(0, ms);
}

function serverTimingHeader(timing, now, bootAt) {
  const parts = [`app;dur=${Math.max(0, now - timing.start)}`];
  for (const [name, ms] of Object.entries(timing.marks)) parts.push(`${name};dur=${Math.round(ms)}`);
  if (timing.cold) parts.push(`cold;dur=${Math.max(0, timing.start - bootAt)}`);
  return parts.join(", ");
}

module.exports = { startServerTiming, addServerTiming, serverTimingHeader };
