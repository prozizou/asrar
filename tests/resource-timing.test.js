// Mesure réseau précise des appels API (lib/resourceTiming.js).
import { describe, expect, it } from 'vitest';
import { networkTimings } from '../lib/resourceTiming';
import { sanitizeDiagnostic } from '../lib/diagnosticPrivacy';

describe('Resource Timing des appels API', () => {
  it('sépare file d’attente, connexion, aller-retour, téléchargement et retard de la page', () => {
    const entry = { startTime: 1000, connectStart: 1010, connectEnd: 1400, requestStart: 1420, responseStart: 1900, responseEnd: 1950 };
    expect(networkTimings(entry, 4900)).toEqual({ netQueue: 420, netConnect: 390, netWait: 480, netDownload: 50, lag: 3000 });
  });
  it('connexion réutilisée : netConnect 0 ; sans entrée exploitable : rien', () => {
    expect(networkTimings({ startTime: 0, connectStart: 5, connectEnd: 5, requestStart: 5, responseStart: 105, responseEnd: 110 }, 110))
      .toEqual({ netQueue: 5, netConnect: 0, netWait: 100, netDownload: 5, lag: 5 });
    expect(networkTimings(null, 10)).toEqual({});
    // Entrée opaque (autre origine sans Timing-Allow-Origin) : zéros → ignorée.
    expect(networkTimings({ startTime: 10, requestStart: 0, responseStart: 0, responseEnd: 50 }, 60)).toEqual({});
  });
  it('les diagnostics conservent ces durées', () => {
    const event = sanitizeDiagnostic({ kind: 'slow_api', endpoint: 'check-access', durationMs: 5600,
      details: { measurement: 'api', timings: { headers: 5600, server: 30, netQueue: 20, netConnect: 0, netWait: 400, netDownload: 5, lag: 5100 } } });
    expect(event.details.timings).toEqual({ headers: 5600, server: 30, netQueue: 20, netConnect: 0, netWait: 400, netDownload: 5, lag: 5100 });
  });
});
