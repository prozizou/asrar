import { describe, it, expect } from 'vitest';
import { freshTyping, typingLabel } from '../lib/asrarChat/live';

describe('Indicateur « écrit… »', () => {
  it('garde les signaux de moins de 6 s, hors soi', () => {
    const now = 100_000;
    expect(freshTyping({ a: now - 1000, b: now - 7000, moi: now }, 'moi', now)).toEqual(['a']);
    expect(freshTyping(null, 'moi', now)).toEqual([]);
  });
  it('libellé de la liste des discussions', () => {
    expect(typingLabel([], true)).toBe('');
    expect(typingLabel(['Awa'], true)).toBe('écrit…');
    expect(typingLabel(['Awa'], false)).toBe('Awa écrit…');
    expect(typingLabel([''], false)).toBe('Quelqu’un écrit…');
    expect(typingLabel(['Awa', 'Ali'], false)).toBe('2 personnes écrivent…');
  });
});
