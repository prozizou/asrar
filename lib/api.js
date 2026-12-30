'use client';
// Client des fonctions /api protégées — équivalent de js/api-content.js.
// Joint automatiquement le jeton d'identité Firebase. Les appels partent en
// relatif (/api/…) puis sont proxifiés vers le backend par next.config.mjs.
import { onAuthStateChanged } from 'firebase/auth';
import { auth } from './firebase';
import { reportDiagnostic, diagnosticBreadcrumb, LAG_THRESHOLD_MS } from './diagnostics';
import { parseServerTiming } from './serverTimingParse';
import { networkTimings, findResourceEntry } from './resourceTiming';
import { isRetrySafe, isTransientFailure, shortTimeout, RETRY_DELAY_MS, SAFE_READ_TIMEOUT_MS } from './apiRetry';

// Sur un réseau mobile instable, une requête peut rester EN ATTENTE sans
// jamais aboutir ni échouer (pas d'erreur réseau, pas de réponse) — sans
// borne de temps, l'appelant (ex. le clic sur un secret) restait bloqué
// indéfiniment, sans le moindre retour visible pour l'utilisateur. D'où ce
// délai, sur les trois étapes qui font un aller-retour réseau : l'attente de
// l'état d'auth, le rafraîchissement du jeton, et la requête elle-même.
const TIMEOUT_MS = 15000;
const TIMEOUT_MSG = 'Connexion trop lente. Réessayez.';

function withTimeout(promise, ms = TIMEOUT_MS, message = TIMEOUT_MSG, onTimeout = () => {}) {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => {
      onTimeout();
      reject(Object.assign(new Error(message), { status: 0, timeout: true }));
    }, ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

// Attend l'état d'auth puis détache l'écouteur, y compris après expiration.
export function authReady() {
  return new Promise((resolve, reject) => {
    let unsubscribe = () => {};
    let settled = false;
    const finish = (error, user = null) => {
      settled = true;
      clearTimeout(timer);
      unsubscribe();
      if (error) reject(error);
      else resolve(user);
    };
    const timer = setTimeout(() => finish(Object.assign(new Error(TIMEOUT_MSG), { status: 0, timeout: true })), TIMEOUT_MS);
    unsubscribe = onAuthStateChanged(auth, (user) => finish(null, user), (error) => finish(error));
    if (settled) unsubscribe();
  });
}

const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// Passages en arrière-plan : une requête en cours pendant que l'application
// est masquée est gelée par le téléphone (minuteries et réseau suspendus) —
// sa durée ne mesure rien. Diagnostic du 24/12/2026 : thread.list « en
// attente » 13 min et conv.list à 3,4 s, toutes lancées avant la mise en veille.
let hiddenEpoch = 0;
if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') hiddenEpoch += 1; });
}
const wasHidden = (epoch) => epoch !== hiddenEpoch || (typeof document !== 'undefined' && document.visibilityState === 'hidden');

// POST JSON vers /api/<path> avec le jeton injecté.
// Lève une Error (avec .status) en cas d'échec — y compris un délai dépassé
// ou une réponse 200 dont le corps est tronqué/invalide (voir plus bas :
// incident constaté en prod, app/zikr/page.tsx plantait sur `g.members.filter`
// après avoir reçu `{}` en silence).
export async function apiPost(path, payload = {}) {
  const startedAt = Date.now();
  const details = { measurement: 'api', task: 'api', method: 'POST', phase: 'auth', outcome: 'pending', timings: {}, action: typeof payload?.action === 'string' ? payload.action : '' };
  const stack = new Error().stack;
  const epoch = hiddenEpoch;
  diagnosticBreadcrumb?.('api-start', '/api/' + path);
  const safe = isRetrySafe(path, payload);
  const timeoutMs = safe && shortTimeout(path) ? SAFE_READ_TIMEOUT_MS : TIMEOUT_MS;
  try {
    let result;
    try { result = await requestPost(path, payload, details, timeoutMs); }
    catch (error) {
      if (!safe || !isTransientFailure(error)) throw error;
      await pause(RETRY_DELAY_MS);
      details.retried = true; details.phase = 'auth'; details.timings = {};
      result = await requestPost(path, payload, details, timeoutMs);
    }
    details.outcome = 'success'; details.phase = 'complete'; details.timings.total = Date.now() - startedAt;
    if (Date.now() - startedAt > LAG_THRESHOLD_MS && !wasHidden(epoch)) reportDiagnostic({ kind: 'slow_api', stack, details, endpoint: path, durationMs: Date.now() - startedAt });
    return result;
  } catch (error) {
    details.outcome = 'error'; details.timings.total = Date.now() - startedAt;
    if (!(details.phase in details.timings)) details.timings[details.phase] = Math.max(0, details.timings.total - Object.entries(details.timings).filter(([key]) => key !== 'total').reduce((sum, [, n]) => sum + n, 0));
    if ((error.status === 0 && !wasHidden(epoch)) || error.status >= 500 || error.invalidResponse) {
      reportDiagnostic({ kind: 'api', stack, details, name: error.timeout ? 'AbortError' : error.status === 0 ? 'NetworkError' : error.invalidResponse ? 'SyntaxError' : 'Error', endpoint: path, statusCode: error.status, durationMs: Date.now() - startedAt });
    }
    throw error;
  } finally { diagnosticBreadcrumb?.('api-end', '/api/' + path); }
}

// En-tête Server-Timing (server/serverTiming.js) : part de l'attente passée
// dans la fonction (server), dont la vérification du jeton (serverAuth), et
// démarrage à froid de l'instance (cold). headers − server ≈ réseau.
function readServerTiming(response, details) {
  try {
    const parsed = parseServerTiming(response.headers?.get?.('Server-Timing'));
    if (parsed.app != null) details.timings.server = parsed.app;
    if (parsed.auth != null) details.timings.serverAuth = parsed.auth;
    if (parsed.cold != null) { details.cold = true; details.timings.boot = parsed.cold; }
  } catch { /* mesure facultative */ }
}

async function requestPost(path, payload, details, timeoutMs = TIMEOUT_MS) {
  let phaseStart = Date.now();
  const user = auth.currentUser || (await authReady());
  details.timings.auth = Date.now() - phaseStart;
  if (!user) throw Object.assign(new Error('Non connecté.'), { status: 401 });

  details.phase = 'token'; phaseStart = Date.now();
  const idToken = await withTimeout(user.getIdToken(), timeoutMs);

  details.timings.token = Date.now() - phaseStart;
  const controller = new AbortController();
  const readResponse = async () => {
    details.phase = 'headers'; phaseStart = Date.now();
    const perfStart = typeof performance !== 'undefined' ? performance.now() : 0;
    let r;
    try {
      r = await fetch('/api/' + path, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...payload, idToken }),
        signal: controller.signal,
      });
    } catch (e) {
      if (e.name === 'AbortError') throw Object.assign(new Error(TIMEOUT_MSG), { status: 0, timeout: true });
      throw Object.assign(new Error('Problème de connexion réseau.'), { status: 0 });
    }

    // Un échec de parsing JSON sur une réponse 200 (OK) NE DOIT PAS être avalé
    // en silence : renvoyer `{}` comme si c'était une réponse valide laissait
    // chaque appelant recevoir un objet vide, indiscernable d'une vraie
    // réponse incomplète — tout code qui suppose ensuite la présence d'un
    // champ (ex. `g.members.filter(...)`, app/zikr/page.tsx) plante alors sur
    // un TypeError, sur un réseau juste assez instable pour tronquer le corps
    // de la réponse sans faire échouer la requête elle-même. Sur une réponse
    // en ERREUR (!r.ok), le corps échoue plus souvent à parser (proxy/CDN qui
    // renvoie du HTML) — `{}` y reste un repli sûr, seul `data.error` en
    // dépend, avec son propre message par défaut juste en dessous.
    details.timings.headers = Date.now() - phaseStart;
    const handledAt = typeof performance !== 'undefined' ? performance.now() : NaN;
    readServerTiming(r, details);
    details.phase = 'json'; phaseStart = Date.now();
    let data;
    try {
      data = await r.json();
    } catch (e) {
      if (e.name === 'AbortError') throw Object.assign(new Error(TIMEOUT_MSG), { status: 0, timeout: true });
      if (!r.ok) data = {};
      else throw Object.assign(new Error('Réponse invalide du serveur.'), { status: r.status, invalidResponse: true });
    }
    details.timings.json = Date.now() - phaseStart;
    // Après lecture du corps : l'entrée Resource Timing est complète.
    Object.assign(details.timings, networkTimings(findResourceEntry('/api/' + path, perfStart), handledAt));
    if (!r.ok) {
      const message = r.status >= 500 ? 'Le service est temporairement indisponible. Réessayez dans un instant.' :
        data.error || (r.status === 401 ? 'Reconnectez-vous pour continuer.' : r.status === 403 ? 'Votre compte ne permet pas cette action.' :
          r.status === 429 ? 'Trop de demandes. Patientez une minute.' : 'La demande ne peut pas être traitée. Vérifiez les informations.');
      throw Object.assign(new Error(message), { status: r.status, code: data.code });
    }
    return data;
  };
  // La limite couvre les en-têtes ET le corps JSON, y compris un corps qui
  // reste suspendu après une réponse 200.
  return withTimeout(readResponse(), timeoutMs, TIMEOUT_MSG, () => controller.abort());
}
