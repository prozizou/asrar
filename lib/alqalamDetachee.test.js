import { describe, it, expect } from 'vitest';
import { buildDetachedText, detachedLetters, MAX_DETACHED_LETTERS } from './alqalamDetachee';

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
    const long = 'ش'.repeat(Math.floor(MAX_DETACHED_LETTERS / 1000) + 1);
    expect(buildDetachedText(long).error).toBe('tooLong');
    // Une sourate moyenne passe : 100 × ش = 100 000 lettres.
    expect(buildDetachedText('ش'.repeat(100)).total).toBe(100000);
  });
});
