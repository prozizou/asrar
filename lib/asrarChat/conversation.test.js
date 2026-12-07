import { describe, it, expect } from 'vitest';
import {
  dayLabel, groupPosition, keepMediaUrls, urlExpiresAt, formatClock, pseudoPeaks, peaksFromSamples, readStatus, GROUP_GAP_MS,
} from './conversation';

const at = (y, mo, d, h = 12, mi = 0) => new Date(y, mo - 1, d, h, mi).getTime();
const signed = (expiresS) => `https://api.cloudinary.com/v1_1/x/video/download?expires_at=${expiresS}&public_id=a&signature=s${expiresS}`;

describe('Séparateurs de jour', () => {
  const now = at(2026, 12, 7, 22);
  it('Aujourd’hui, Hier, jour de la semaine, puis date', () => {
    expect(dayLabel(at(2026, 12, 7, 1), now)).toBe('Aujourd’hui');
    expect(dayLabel(at(2026, 12, 6, 23), now)).toBe('Hier');
    expect(dayLabel(at(2026, 12, 3), now)).toBe('Jeudi');
    expect(dayLabel(at(2026, 11, 23), now)).toBe('23 novembre');
    expect(dayLabel(at(2025, 11, 23), now)).toBe('23 novembre 2025');
  });
});

describe('Regroupement par auteur', () => {
  const base = at(2026, 12, 7, 10);
  const msgs = [
    { id: 'a', uid: 'u1', at: base },
    { id: 'b', uid: 'u1', at: base + 60_000 },
    { id: 'c', uid: 'u2', at: base + 120_000 },
    { id: 'd', uid: 'u2', at: base + 120_000 + GROUP_GAP_MS + 1 },
    { id: 'e', uid: 'u2', at: at(2026, 12, 8, 0, 1) },
  ];
  it('même auteur et rapprochés : un groupe ; changement d’auteur, pause ou jour : nouveau groupe', () => {
    expect(msgs.map((_, i) => groupPosition(msgs, i))).toEqual([
      { first: true, last: false }, { first: false, last: true },
      { first: true, last: true }, { first: true, last: true }, { first: true, last: true },
    ]);
  });
});

describe('Liens signés stables', () => {
  const now = 1_800_000_000_000;
  const media = (url) => ({ kind: 'audio', bytes: 10, url });
  it('garde l’ancien lien encore valable : le vocal ne revient pas à 0:00', () => {
    const prev = [{ id: 'm1', media: media(signed(now / 1000 + 600)) }];
    const next = [{ id: 'm1', media: media(signed(now / 1000 + 900)) }];
    expect(keepMediaUrls(prev, next, now)[0].media.url).toBe(prev[0].media.url);
  });
  it('prend le nouveau lien quand l’ancien expire bientôt', () => {
    const prev = [{ id: 'm1', media: media(signed(now / 1000 + 60)) }];
    const next = [{ id: 'm1', media: media(signed(now / 1000 + 900)) }];
    expect(keepMediaUrls(prev, next, now)[0].media.url).toBe(next[0].media.url);
  });
  it('remplace un lien qui a échoué, même s’il semble valable', () => {
    const prev = [{ id: 'm1', media: media(signed(now / 1000 + 600)) }];
    const next = [{ id: 'm1', media: media(signed(now / 1000 + 900)) }];
    expect(keepMediaUrls(prev, next, now, new Set([prev[0].media.url]))[0].media.url).toBe(next[0].media.url);
  });
  it('lit la date d’expiration', () => {
    expect(urlExpiresAt(signed(1234))).toBe(1_234_000);
    expect(urlExpiresAt('pas une url')).toBe(0);
  });
});

describe('Vocaux', () => {
  it('durée m:ss', () => {
    expect(formatClock(0)).toBe('0:00');
    expect(formatClock(7.4)).toBe('0:07');
    expect(formatClock(75)).toBe('1:15');
    expect(formatClock(Infinity)).toBe('0:00');
  });
  it('forme d’onde de remplacement déterministe et bornée', () => {
    const a = pseudoPeaks('msg1');
    expect(a).toHaveLength(36);
    expect(pseudoPeaks('msg1')).toEqual(a);
    expect(pseudoPeaks('msg2')).not.toEqual(a);
    expect(Math.min(...a)).toBeGreaterThanOrEqual(0.18);
    expect(Math.max(...a)).toBeLessThanOrEqual(1);
  });
  it('forme d’onde réelle normalisée', () => {
    const samples = new Float32Array(3600).map((_, i) => (i < 1800 ? 0.1 : 0.5) * (i % 2 ? 1 : -1));
    const p = peaksFromSamples(samples, 36);
    expect(p).toHaveLength(36);
    expect(p[35]).toBe(1);
    expect(p[0]).toBeLessThan(0.4);
  });
});

describe('Coches de lecture', () => {
  const m = { id: '-N2', at: 1000 };
  it('discussion privée : lu quand l’autre a lu ce message', () => {
    expect(readStatus({ m, convType: 'dm', meta: { peerReadMid: '-N1' } })).toBe('sent');
    expect(readStatus({ m, convType: 'dm', meta: { peerReadMid: '-N2' } })).toBe('read');
    expect(readStatus({ m, convType: 'dm', meta: { peerReadAt: 2000 } })).toBe('read');
  });
  it('groupe : lu par une partie, puis par tous', () => {
    expect(readStatus({ m, convType: 'group', meta: { readCount: {} }, membersCount: 4 })).toBe('sent');
    expect(readStatus({ m, convType: 'group', meta: { readCount: { '-N2': 2 } }, membersCount: 4 })).toBe('partial');
    expect(readStatus({ m, convType: 'group', meta: { readCount: { '-N2': 3 } }, membersCount: 4 })).toBe('read');
  });
  it('chaîne : pas de coches', () => {
    expect(readStatus({ m, convType: 'channel' })).toBeNull();
  });
});
