import { describe, it, expect } from 'vitest';
import { verseReference, numberToAngelName, numberToJinnName, buildAngelNames } from './rouwhania';

describe('verseReference', () => {
  it("n'affiche jamais un identifiant Firebase", () => {
    expect(verseReference('-NQW-QC_Fo7rEAPR3YDC')).toBe('');
    expect(verseReference('-NT5S931r6sOMc7URAE8')).toBe('');
    expect(verseReference('-Odiwsu7lNHNf_P5AOBU')).toBe('');
  });
  it('garde une vraie référence', () => {
    expect(verseReference('Al-Jumu‘a 62:11')).toBe('Al-Jumu‘a 62:11');
    expect(verseReference(' 2:255 ')).toBe('2:255');
  });
  it('vide si absente', () => {
    expect(verseReference(undefined)).toBe('');
    expect(verseReference('')).toBe('');
  });
});

describe('Noms des rouwhanes et des jinns', () => {
  it('le jinn reprend les lettres du rouwhane, terminées par « ش » au lieu de « ائيل »', () => {
    for (const n of [1313741, 187864963, 6685536, 118495, 7]) {
      const angel = numberToAngelName(n), jinn = numberToJinnName(n);
      expect(angel.arabic.endsWith('ائيل')).toBe(true);
      expect(jinn.arabic).toBe(angel.arabic.slice(0, -4) + 'ش');
      expect(jinn.transcript).toBe(angel.transcript.replace(/-ilou$/, '-choun'));
    }
  });
  it('chaque rouwhane de la liste a son jinn', () => {
    const { list } = buildAngelNames({ v1m1: 1313741, v1m2: 0, v2m1: 6685536, v2m2: 0, v3m1: 0, v3m2: 0, total: 118495 });
    expect(list.map((x) => x.jinnArabic)).toEqual(list.map((x) => x.arabic.slice(0, -4) + 'ش'));
  });
});
