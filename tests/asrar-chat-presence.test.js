import { describe, it, expect } from 'vitest';
import { lastSeenLabel } from '../lib/asrarChat/presence';

const now = new Date(2026, 11, 30, 19, 53).getTime(); // mercredi 30 déc. 2026, 19:53
const at = (d, h, m) => new Date(2026, 11, d, h, m).getTime();

describe('Présence : en ligne ou dernière fois en ligne', () => {
  it('forme longue (en-tête, membres du groupe)', () => {
    expect(lastSeenLabel(0, now)).toBe('');
    expect(lastSeenLabel(now - 60_000, now)).toBe('en ligne');
    expect(lastSeenLabel(now - 5 * 60_000, now)).toBe('vu il y a 5 min');
    expect(lastSeenLabel(at(30, 14, 5), now)).toBe('vu aujourd’hui à 14:05');
    expect(lastSeenLabel(at(29, 23, 50), now)).toBe('vu hier à 23:50');
    expect(lastSeenLabel(at(26, 10, 0), now)).toBe('vu sam. à 10:00');
    expect(lastSeenLabel(at(16, 10, 0), now)).toBe('vu le 16 déc.');
    expect(lastSeenLabel(new Date(2025, 4, 2).getTime(), now)).toBe('vu le 2 mai 2025');
  });
  it('forme courte (liste des discussions)', () => {
    expect(lastSeenLabel(now - 60_000, now, true)).toBe('en ligne');
    expect(lastSeenLabel(now - 12 * 60_000, now, true)).toBe('il y a 12 min');
    expect(lastSeenLabel(at(30, 14, 5), now, true)).toBe('à 14:05');
    expect(lastSeenLabel(at(29, 9, 0), now, true)).toBe('hier');
    expect(lastSeenLabel(at(26, 9, 0), now, true)).toBe('sam.');
    expect(lastSeenLabel(at(15, 9, 0), now, true)).toBe('15 déc.');
  });
});
