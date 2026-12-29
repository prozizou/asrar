// Temps serveur des API (server/serverTiming.js → en-tête Server-Timing →
// lib/api.js → diagnostics de lenteur).
import { describe, expect, it } from 'vitest';
import { createRequire } from 'node:module';
import { parseServerTiming } from '../lib/serverTimingParse';
import { sanitizeDiagnostic } from '../lib/diagnosticPrivacy';

const require = createRequire(import.meta.url);
const { startServerTiming, addServerTiming, serverTimingHeader } = require('../server/serverTiming.js');

function fakeRes() {
  const res = { headers: {}, headersSent: false, written: null,
    setHeader(k, v) { this.headers[k] = v; },
    writeHead(code) { this.written = code; this.headersSent = true; return this; } };
  return res;
}

describe('Server-Timing', () => {
  it('en-tête : durée totale, étapes, démarrage à froid', () => {
    expect(serverTimingHeader({ start: 1000, cold: true, marks: { auth: 40.4 } }, 1250, 200)).toBe('app;dur=250, auth;dur=40, cold;dur=800');
    expect(serverTimingHeader({ start: 1000, cold: false, marks: {} }, 1100, 0)).toBe('app;dur=100');
  });

  it('posé à l’envoi de la réponse ; seule la première requête de l’instance est « à froid »', async () => {
    const first = fakeRes();
    startServerTiming(first);
    await Promise.resolve();
    addServerTiming('auth', 12);
    first.writeHead(200);
    const h1 = parseServerTiming(first.headers['Server-Timing']);
    expect(h1.app).toBeGreaterThanOrEqual(0);
    expect(h1.auth).toBe(12);
    const second = fakeRes();
    startServerTiming(second);
    second.writeHead(200);
    // Le module a pu servir d'autres requêtes avant ce test : seule la seconde est vérifiée.
    expect(parseServerTiming(second.headers['Server-Timing']).cold).toBeUndefined();
  });

  it('lecture côté navigateur : noms connus uniquement', () => {
    expect(parseServerTiming('app;dur=120.6, auth;desc="x";dur=40, cold;dur=900, db;dur=5')).toEqual({ app: 121, auth: 40, cold: 900 });
    expect(parseServerTiming('')).toEqual({});
    expect(parseServerTiming('app;dur=abc')).toEqual({});
  });

  it('les diagnostics conservent temps serveur et démarrage à froid', () => {
    const event = sanitizeDiagnostic({ kind: 'slow_api', endpoint: 'check-access', durationMs: 1400,
      details: { measurement: 'api', cold: true, timings: { headers: 1380, server: 1200, serverAuth: 300, boot: 900, secret: 5 } } });
    expect(event.details.cold).toBe(true);
    expect(event.details.timings).toEqual({ headers: 1380, server: 1200, serverAuth: 300, boot: 900 });
  });
});
