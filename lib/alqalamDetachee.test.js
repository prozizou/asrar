import { describe, it, expect } from 'vitest';
import { buildDetachedText, detachedLetters, splitDetachedParts, MAX_DETACHED_LETTERS, MAX_DETACHED_TOTAL } from './alqalamDetachee';

describe('Écriture détachée', () => {
  it('الله : ا ×1, ل ×30, ل ×30, ه ×5', () => {
    const r = buildDetachedText('الله');
    expect(r.letters.map((l) => [l.letter, l.value])).toEqual([['ا', 1], ['ل', 30], ['ل', 30], ['ه', 5]]);
    expect(r.total).toBe(66);
    const parts = r.text.split(' ');
    expect(parts).toHaveLength(66);
    expect(parts[0]).toBe('ا');
    expect(parts.slice(1, 61).every((p) => p === 'ل')).toBe(true);
    expect(parts.slice(61)).toEqual(['ه', 'ه', 'ه', 'ه', 'ه']);
  });

  it('ignore voyelles, chadda, tatwil, espaces et lettres latines', () => {
    expect(detachedLetters('اللَّـهُ abc').map((l) => l.letter).join('')).toBe('الله');
  });

  it('variantes des sourates (ک, ٱ, ی) comptées comme la lettre arabe', () => {
    expect(detachedLetters('کٱی').map((l) => [l.letter, l.value])).toEqual([['ك', 20], ['ا', 1], ['ي', 10]]);
  });

  it('valeurs maghrébines : ص 60, س 300, ش 1000', () => {
    expect(detachedLetters('صسش').map((l) => l.value)).toEqual([60, 300, 1000]);
  });

  it('texte vide ou trop long refusé', () => {
    expect(buildDetachedText('abc').error).toBe('empty');
    const long = 'ش'.repeat(Math.floor(MAX_DETACHED_TOTAL / 1000) + 1);
    expect(buildDetachedText(long).error).toBe('tooLong');
    // Une sourate moyenne tient en une partie : 100 × ش = 100 000 lettres.
    const r = buildDetachedText('ش'.repeat(100));
    expect(r.total).toBe(100000);
    expect(r.parts).toHaveLength(1);
  });

  it('texte long découpé en parties sans couper de lettre', () => {
    // 700 × ش = 700 000 lettres → 300 000 + 300 000 + 100 000.
    const input = 'ش'.repeat(700);
    const first = buildDetachedText(input);
    expect(first.total).toBe(700000);
    expect(first.parts.map((p) => p.total)).toEqual([300000, 300000, 100000]);
    expect(first.part).toBe(0);
    expect(first.text.split(' ')).toHaveLength(300000);
    const last = buildDetachedText(input, 2);
    expect(last.part).toBe(2);
    expect(last.text.split(' ')).toHaveLength(100000);
    // Partie hors limites : ramenée à la dernière.
    expect(buildDetachedText(input, 9).part).toBe(2);
  });

  it('parties : chaque partie ≤ maximum, total conservé', () => {
    const letters = detachedLetters('بسم الله الرحمن الرحيم شش'.repeat(200));
    const parts = splitDetachedParts(letters, 5000);
    expect(parts.every((p) => p.total <= 5000)).toBe(true);
    expect(parts.reduce((n, p) => n + p.total, 0)).toBe(letters.reduce((n, l) => n + l.value, 0));
    expect(parts[0].start).toBe(0);
    expect(parts.at(-1).end).toBe(letters.length);
    parts.slice(1).forEach((p, i) => expect(p.start).toBe(parts[i].end));
    expect(MAX_DETACHED_LETTERS).toBe(300000);
  });
});
