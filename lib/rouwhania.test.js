import { describe, it, expect } from 'vitest';
import { verseReference } from './rouwhania';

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
