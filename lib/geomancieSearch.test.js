import { describe, it, expect } from 'vitest';
import { generateAllHouses, figureToJsonIndex, houseModalData } from './geomancie';
import { findRanges, highlightParts, normalizeQuery, searchThemeInterpretations } from './geomancieSearch';

describe('findRanges / highlightParts', () => {
  it('ignore la casse et les accents, positions dans le texte d\'origine', () => {
    const text = 'Risque de Maladie. Une maladié passagère.';
    expect(findRanges(text, 'maladie')).toEqual([[10, 17], [23, 30]]);
    expect(findRanges(text, 'MALADIÉ')).toEqual([[10, 17], [23, 30]]);
  });
  it('gère œ et les termes trop courts', () => {
    expect(findRanges('Un cœur ouvert', 'coeur')).toEqual([[3, 7]]);
    expect(findRanges('abc', 'a')).toEqual([]);
    expect(normalizeQuery('  Ma   Ladie ')).toBe('ma ladie');
  });
  it('découpe en morceaux surlignés', () => {
    expect(highlightParts('La santé, la Santé.', 'sante')).toEqual([
      { text: 'La ', hit: false },
      { text: 'santé', hit: true },
      { text: ', la ', hit: false },
      { text: 'Santé', hit: true },
      { text: '.', hit: false },
    ]);
    expect(highlightParts('Rien', 'xy')).toEqual([{ text: 'Rien', hit: false }]);
  });
});

describe('searchThemeInterpretations', () => {
  const houses = generateAllHouses([[1, 2, 2, 2], [1, 1, 2, 1], [2, 1, 1, 2], [1, 2, 1, 1]]);
  // Une entrée par figure ; seule la Parole de M1 parle de maladie.
  const target = houseModalData(0, houses, null).calc.step1Key;
  const fbData = [];
  for (const [key, idx] of Object.entries(figureToJsonIndex)) {
    fbData[idx] = {
      titre: `Fig${key} (x)`,
      domaine: key === target ? 'Santé et maladie' : 'Voyage',
      interpretation: key === target
        ? 'Une maladie se déclare. Guérison rapide. La MALADIE recule.'
        : 'Rien de particulier. Tout va bien.',
    };
  }

  it('renvoie chaque maison dont un bloc contient le terme', () => {
    const r = searchThemeInterpretations(houses, fbData, 'maladie');
    expect(r.houses.map((h) => h.houseIndex)).toContain(0);
    for (const h of r.houses) {
      const d = houseModalData(h.houseIndex, houses, fbData);
      const keys = [d.calc.step1Key, d.calc.step2Key];
      if (d.kind !== 'normal') keys.push(d.houseKey);
      expect(keys).toContain(target);
      expect(h.houseName).toBe(d.houseName);
      for (const hit of h.hits) {
        expect(hit.titre).toBe(`Fig${target} (x)`);
        expect(hit.text).not.toMatch(/Guérison/);
      }
    }
    const hitsPerBlock = r.houses[0].hits.filter((x) => x.block === r.houses[0].hits[0].block);
    expect(hitsPerBlock.map((x) => x.field)).toEqual(['domaine', 'interpretation', 'interpretation']);
    expect(r.total).toBe(r.houses.reduce((n, h) => n + h.hits.reduce((m, x) => m + x.ranges.length, 0), 0));
  });

  it('aucune maison sans données, sans terme ou sans occurrence', () => {
    expect(searchThemeInterpretations(houses, [], 'maladie').houses).toEqual([]);
    expect(searchThemeInterpretations(houses, fbData, ' m ').houses).toEqual([]);
    expect(searchThemeInterpretations(houses, fbData, 'mariage')).toEqual({ total: 0, houses: [] });
  });
});
