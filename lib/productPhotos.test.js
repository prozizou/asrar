import { describe, it, expect } from 'vitest';
import { photoCountError, makeMainPhoto, priceDigits, formatPrice, MIN_PHOTOS, MAX_PHOTOS } from './productPhotos';

describe('Photos du produit : 1 à 5', () => {
  it('refuse 0 et 6 photos, accepte de 1 à 5', () => {
    expect(MIN_PHOTOS).toBe(1);
    expect(MAX_PHOTOS).toBe(5);
    expect(photoCountError(0)).toMatch(/au moins 1 photo/);
    expect(photoCountError(6)).toMatch(/5 photos au maximum/);
    for (const n of [1, 2, 3, 4, 5]) expect(photoCountError(n)).toBeNull();
  });
  it('la photo choisie passe en tête et devient la principale', () => {
    expect(makeMainPhoto(['a', 'b', 'c'], 2)).toEqual(['c', 'a', 'b']);
    expect(makeMainPhoto(['a'], 0)).toEqual(['a']);
    expect(makeMainPhoto(['a', 'b'], 5)).toEqual(['a', 'b']);
  });
});

describe('Prix en FCFA', () => {
  it('ne garde que les chiffres et sépare les milliers', () => {
    expect(priceDigits('25 000 FCFA')).toBe('25000');
    expect(priceDigits('007')).toBe('7');
    expect(formatPrice('2500000')).toBe('2 500 000');
    expect(formatPrice('950')).toBe('950');
    expect(formatPrice('')).toBe('');
  });
});
