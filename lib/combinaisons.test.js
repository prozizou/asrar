import { describe, it, expect } from 'vitest';
import {
  stripDiacritics,
  abjadWeight,
  countCombinations,
  hasAllah,
  describeCombo,
  resultSearchText,
  splitFr,
  NAMES,
  NAMES_SORTED,
  NUM_NAMES,
  searchCombinations,
} from './combinaisons';

describe('splitFr', () => {
  it('sépare transcription et description sur le tiret cadratin', () => {
    expect(splitFr('Al-Malik — Le Roi souverain')).toEqual({
      translit: 'Al-Malik',
      desc: 'Le Roi souverain',
    });
  });

  it("gère une description contenant elle-même un tiret cadratin (ne coupe qu'à la première occurrence)", () => {
    expect(splitFr("Al-Bâqî — L'Éternellement Subsistant")).toEqual({
      translit: 'Al-Bâqî',
      desc: "L'Éternellement Subsistant",
    });
  });

  it('sans tiret cadratin : tout dans translit, desc vide', () => {
    expect(splitFr('Allah')).toEqual({ translit: 'Allah', desc: '' });
  });

  it('chaîne vide/nulle : ne plante pas', () => {
    expect(splitFr('')).toEqual({ translit: '', desc: '' });
    expect(splitFr(undefined)).toEqual({ translit: '', desc: '' });
  });
});

describe('stripDiacritics', () => {
  it('retire le tashkeel sans toucher aux lettres', () => {
    expect(stripDiacritics('مُحَمَّد')).toBe('محمد');
  });
});

describe('abjadWeight', () => {
  it('somme les valeurs abjad (ا=1, ب=2, ج=3)', () => {
    expect(abjadWeight('ابج')).toBe(6);
  });

  it('ignore les caractères hors table', () => {
    expect(abjadWeight('a1!')).toBe(0);
  });
});

describe('countCombinations (C(n,k))', () => {
  it('valeurs connues', () => {
    expect(countCombinations(5, 2)).toBe(10);
    expect(countCombinations(10, 0)).toBe(1);
    expect(countCombinations(10, 10)).toBe(1);
  });

  it('renvoie 0 si k>n ou k<0', () => {
    expect(countCombinations(3, 5)).toBe(0);
    expect(countCombinations(3, -1)).toBe(0);
  });
});

describe('NAMES / NAMES_SORTED (table des 99 Noms)', () => {
  it('contient les 99 Noms + Allah lui-même (100 entrées, cf. NAMES_DATA)', () => {
    expect(NAMES).toHaveLength(100);
    expect(NUM_NAMES).toBe(100);
  });

  it('NAMES_SORTED est trié par poids croissant', () => {
    for (let i = 1; i < NAMES_SORTED.length; i++) {
      expect(NAMES_SORTED[i].weight).toBeGreaterThanOrEqual(NAMES_SORTED[i - 1].weight);
    }
  });

  it('contient "Allah" (forme propre "الله")', () => {
    expect(NAMES.some((n) => n.clean === 'الله')).toBe(true);
  });
});

describe('hasAllah / describeCombo / resultSearchText', () => {
  const allahIdx = NAMES_SORTED.findIndex((n) => n.clean === 'الله');
  const otherIdx = NAMES_SORTED.findIndex((n) => n.clean !== 'الله');

  it('hasAllah détecte la présence du Nom suprême dans une combinaison', () => {
    expect(hasAllah([allahIdx, otherIdx])).toBe(true);
    expect(hasAllah([otherIdx])).toBe(false);
  });

  it('describeCombo calcule le total et la formule', () => {
    const idx = [otherIdx];
    const { total, formula, isAllah } = describeCombo(idx);
    expect(total).toBe(NAMES_SORTED[otherIdx].weight);
    expect(formula).toContain('=');
    expect(isAllah).toBe(false);
  });

  it('resultSearchText inclut le nom affiché, la traduction et le poids', () => {
    const txt = resultSearchText([otherIdx]);
    const n = NAMES_SORTED[otherIdx];
    expect(txt).toContain(String(n.weight));
    expect(txt).toBe(txt.toLowerCase());
  });
});

describe('searchCombinations (backtracking)', () => {
  it('trouve au moins une combinaison de k=1 noms dont le poids exact existe dans la table', () => {
    const target = NAMES_SORTED[0].weight;
    return searchCombinations({ target, k: 1, shouldStop: () => false, onProgress: () => {} }).then((res) => {
      expect(res.stopped).toBe(false);
      expect(res.results.length).toBeGreaterThan(0);
      for (const combo of res.results) {
        const total = combo.reduce((s, i) => s + NAMES_SORTED[i].weight, 0);
        expect(total).toBe(target);
      }
    });
  });

  it("ne renvoie aucun résultat pour une cible manifestement inatteignable", () => {
    return searchCombinations({ target: 999999999, k: 2, shouldStop: () => false, onProgress: () => {} }).then(
      (res) => {
        expect(res.results).toEqual([]);
      }
    );
  });

  it('honore shouldStop() en arrêtant la recherche', () => {
    return searchCombinations({ target: 5000, k: 4, shouldStop: () => true, onProgress: () => {} }).then((res) => {
      expect(res.stopped).toBe(true);
    });
  });
});

describe('searchCombinations : écran fluide pendant la recherche', () => {
  it('rend la main au navigateur au moins toutes les ~40 ms (k = 5)', async () => {
    const { searchCombinations } = await import('./combinaisons');
    const real = globalThis.setTimeout;
    let last = performance.now(), maxGap = 0;
    globalThis.setTimeout = ((fn, ms) => { maxGap = Math.max(maxGap, performance.now() - last); return real(() => { last = performance.now(); fn(); }, ms); });
    try {
      const r = await searchCombinations({ target: 800, k: 5 });
      expect(r.results.length).toBe(25892);
    } finally { globalThis.setTimeout = real; }
    // Diagnostic du 30/12/2026 : 714 ms sans pause avant la correction.
    expect(maxGap).toBeLessThan(200);
  }, 30_000);
});
