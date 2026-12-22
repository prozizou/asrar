import { describe, it, expect } from 'vitest';
import {
  calculatePoidsMystique,
  toEasternArabic,
  normalizeArabic,
  getLetterValue,
  reduceNumber,
  getFactorPairs,
  computeAbajadSums,
  computeEso,
  generateAllWafq3x3,
  generateAllWafq4x4,
  gcd,
  lcm,
  primeFactorization,
  formatFactorization,
  computeMysticSignature,
  letterBreakdown,
  abajadTextStats,
  arabicWords,
  stripLeadingBasmala,
  divisorPairs,
} from './abjad';

describe('calculatePoidsMystique', () => {
  it('renvoie 0 pour une entrée vide', () => {
    expect(calculatePoidsMystique('')).toBe(0);
    expect(calculatePoidsMystique(null)).toBe(0);
  });

  it('somme les valeurs abjad maghrébines lettre par lettre', () => {
    // ا(1) + ب(2) + ج(3) = 6
    expect(calculatePoidsMystique('ابج')).toBe(6);
  });

  it('ignore les diacritiques (tashkeel)', () => {
    // "بَ" = ب + fatha → doit valoir comme "ب" seul (2)
    expect(calculatePoidsMystique('بَ')).toBe(2);
  });
});

describe('toEasternArabic', () => {
  it('convertit les chiffres ASCII en chiffres arabes orientaux', () => {
    expect(toEasternArabic(123)).toBe('١٢٣');
  });

  it('laisse passer le cas spécial "Vœux"', () => {
    expect(toEasternArabic('Vœux')).toBe('حاجة');
  });
});

describe('normalizeArabic', () => {
  it('unifie les variantes de alif/ta marbuta/ya ; ؤ et ئ gardent leur identité', () => {
    expect(normalizeArabic('أإآا')).toBe('اااا');
    expect(normalizeArabic('ؤئى')).toBe('ؤئي');
    expect(normalizeArabic('ة')).toBe('ه');
  });

  it('retire les diacritiques et les caractères hors alphabet arabe', () => {
    expect(normalizeArabic('مُحَمَّد123')).toBe('محمد');
  });
});

describe('getLetterValue', () => {
  it('diffère entre systèmes mashreqi et maghrébi (ص/س/ش inversés)', () => {
    expect(getLetterValue('ص', 'mashriqi')).toBe(90);
    expect(getLetterValue('ص', 'maghrebi')).toBe(60);
  });

  it('renvoie 0 pour un caractère hors table', () => {
    expect(getLetterValue('a', 'mashriqi')).toBe(0);
  });
});

describe('reduceNumber (réduction théosophique)', () => {
  it('réduit itérativement jusqu\'à un chiffre', () => {
    expect(reduceNumber(1234)).toBe(1); // 1+2+3+4=10 → 1+0=1
    expect(reduceNumber(9)).toBe(9);
    expect(reduceNumber(0)).toBe(0);
  });
});

describe('getFactorPairs', () => {
  it('liste toutes les paires a×b=num, a décroissant', () => {
    expect(getFactorPairs(12)).toEqual([
      [6, 2],
      [4, 3],
      [3, 4],
      [2, 6],
    ]);
  });

  it('renvoie un tableau vide pour un nombre premier ou <=1', () => {
    expect(getFactorPairs(7)).toEqual([]);
    expect(getFactorPairs(1)).toEqual([]);
    expect(getFactorPairs(0)).toEqual([]);
  });
});

describe('computeAbajadSums', () => {
  it('traite une entrée purement numérique (ASCII ou arabe oriental) comme un nombre déjà réduit', () => {
    expect(computeAbajadSums('42')).toEqual({ mash: 42, magh: 42 });
    expect(computeAbajadSums('٤٢')).toEqual({ mash: 42, magh: 42 });
  });

  it('calcule les deux totaux abjad pour une entrée en lettres arabes', () => {
    const { mash, magh } = computeAbajadSums('ابج');
    expect(mash).toBe(6); // ا(1)+ب(2)+ج(3), identique dans les deux systèmes
    expect(magh).toBe(6);
  });

  it('renvoie {0,0} pour une entrée vide ou sans lettre reconnue', () => {
    expect(computeAbajadSums('')).toEqual({ mash: 0, magh: 0 });
  });
});

describe('computeEso', () => {
  it('renvoie des tirets pour une valeur nulle/négative', () => {
    expect(computeEso(0).face).toBe('—');
    expect(computeEso(-1).signe).toBe('—');
  });

  it('calcule face/cachée/rouhani/lumineux et le signe zodiacal (v % 12)', () => {
    const r = computeEso(21); // 21 % 12 = 9 → Sagittaire (index 9 dans ZODIAC)
    expect(r.face).toBe('21');
    expect(r.rouhani).toBe('441'); // 21*21
    expect(r.lumineux).toBe('231'); // 21*22/2
    expect(r.signe).toBe('Sagittaire');
  });

  it('associe le reste 0 aux Poissons (ordre 12)', () => {
    const r = computeEso(24); // 24 % 12 = 0 → Poissons
    expect(r.signe).toBe('Poissons');
  });
});

describe('generateAllWafq3x3 (carré magique plein)', () => {
  it('renvoie null sous le seuil (target < 15)', () => {
    expect(generateAllWafq3x3(14)).toBeNull();
  });

  it("chaque ligne/colonne (et la diagonale principale) de la grille 'feu' somme à target", () => {
    // Carré « semi-magique » : rangées, colonnes et diagonale principale
    // égalent target, mais pas l'anti-diagonale (propriété du tracé
    // talismanique traditionnel, pas un carré magique complet).
    const target = 30;
    const { fire } = generateAllWafq3x3(target);
    const sum = (cells) => cells.reduce((s, c) => s + c.v, 0);
    for (const row of fire.grid) expect(sum(row)).toBe(target);
    for (let c = 0; c < 3; c++) expect(sum(fire.grid.map((row) => row[c]))).toBe(target);
    expect(sum([fire.grid[0][0], fire.grid[1][1], fire.grid[2][2]])).toBe(target);
  });
});

describe('generateAllWafq4x4 (carré magique 4×4)', () => {
  it('renvoie null sous le seuil (target < 34)', () => {
    expect(generateAllWafq4x4(33)).toBeNull();
  });

  it("chaque ligne/colonne de la grille 'fire' somme à target", () => {
    const target = 64;
    const { fire } = generateAllWafq4x4(target);
    const sum = (cells) => cells.reduce((s, c) => s + c.v, 0);
    for (const row of fire.grid) expect(sum(row)).toBe(target);
    for (let c = 0; c < 4; c++) expect(sum(fire.grid.map((row) => row[c]))).toBe(target);
  });
});

describe('gcd / lcm', () => {
  it('calcule le PGCD (algorithme d\'Euclide)', () => {
    expect(gcd(200, 170)).toBe(10);
    expect(gcd(0, 5)).toBe(5);
    expect(gcd(7, 13)).toBe(1);
  });

  it('calcule le PPCM, 0 si l\'une des valeurs est nulle', () => {
    expect(lcm(200, 170)).toBe(3400);
    expect(lcm(0, 5)).toBe(0);
  });
});

describe('primeFactorization / formatFactorization', () => {
  it('décompose en facteurs premiers avec exposants', () => {
    expect(primeFactorization(200)).toEqual([[2, 3], [5, 2]]);
    expect(primeFactorization(170)).toEqual([[2, 1], [5, 1], [17, 1]]);
    expect(primeFactorization(1)).toEqual([]);
  });

  it('formate en notation lisible avec exposants en exposant unicode', () => {
    expect(formatFactorization(200)).toBe('2³ × 5²');
    expect(formatFactorization(170)).toBe('2 × 5 × 17');
    expect(formatFactorization(1)).toBe('—');
  });
});

describe('computeMysticSignature', () => {
  it('renvoie null si les deux faces sont nulles', () => {
    expect(computeMysticSignature(0, 0)).toBeNull();
  });

  it('relie les deux faces (union, polarité, produit, racine/cycle communs, structure) — exemple 200/170', () => {
    const s = computeMysticSignature(200, 170);
    expect(s.rMash).toBe(2);
    expect(s.rMagh).toBe(8);
    expect(s.union).toBe(370);
    expect(s.rUnion).toBe(1);
    expect(s.polarite).toBe(30);
    expect(s.rPolarite).toBe(3);
    expect(s.produit).toBe(34000);
    expect(s.racine).toBe(10);
    expect(s.rRacine).toBe(1);
    expect(s.cycle).toBe(3400);
    expect(s.rCycle).toBe(7);
    expect(s.factoMash).toBe('2³ × 5²');
    expect(s.factoMagh).toBe('2 × 5 × 17');
  });
});

describe('letterBreakdown', () => {
  it('renvoie [] pour une entrée numérique ou vide', () => {
    expect(letterBreakdown('200')).toEqual([]);
    expect(letterBreakdown('')).toEqual([]);
  });

  it('détaille chaque lettre avec ses deux valeurs (mashreqi/maghrébi)', () => {
    // ص diffère entre systèmes (90 mashreqi, 60 maghrébi) — cf. getLetterValue.
    expect(letterBreakdown('اص')).toEqual([
      { letter: 'ا', mash: 1, magh: 1 },
      { letter: 'ص', mash: 90, magh: 60 },
    ]);
  });
});

describe('abajadTextStats (module Abajad)', () => {
  it('Basmala : 786 en Mashreqi (حساب الجمل التقليدي), 1026 en Maghrébi', () => {
    const s = abajadTextStats('بسم الله الرحمن الرحيم');
    expect(s.mash).toBe(786);
    expect(s.magh).toBe(1026);
    expect(s.letterCount).toBe(19);
    expect(s.wordCount).toBe(4);
  });

  it('texte coranique Uthmani vocalisé : même valeur que le texte nu', () => {
    // ٱ (alif wasla) compte comme ا ; l'alif suscrit ٰ et la tatwil ne comptent pas.
    const s = abajadTextStats('بِسْمِ ٱللَّهِ ٱلرَّحْمَـٰنِ ٱلرَّحِيمِ');
    expect(s.mash).toBe(786);
    expect(s.magh).toBe(1026);
  });

  it('ignore chiffres, ponctuation et marques de verset ; un nombre seul vaut 0', () => {
    expect(abajadTextStats('الله ﴿١﴾ 42 !').mash).toBe(66);
    expect(abajadTextStats('786').mash).toBe(0);
    expect(abajadTextStats('')).toEqual({ mash: 0, magh: 0, letterCount: 0, wordCount: 0, letters: [] });
  });

  it('détail par lettre dans l’ordre abjad, avec occurrences et sous-totaux', () => {
    const { letters } = abajadTextStats('سلام');
    expect(letters).toEqual([
      { letter: 'ا', count: 1, mash: 1, magh: 1, mashTotal: 1, maghTotal: 1 },
      { letter: 'ل', count: 1, mash: 30, magh: 30, mashTotal: 30, maghTotal: 30 },
      { letter: 'م', count: 1, mash: 40, magh: 40, mashTotal: 40, maghTotal: 40 },
      { letter: 'س', count: 1, mash: 60, magh: 300, mashTotal: 60, maghTotal: 300 },
    ]);
    expect(abajadTextStats('ببب').letters[0]).toMatchObject({ count: 3, mashTotal: 6 });
  });
});

describe('arabicWords / stripLeadingBasmala', () => {
  it('ne compte que les mots contenant des lettres arabes', () => {
    expect(arabicWords('قل هو الله أحد ﴿١﴾')).toEqual(['قل', 'هو', 'الله', 'احد']);
  });

  it('retire la Basmala en tête d’un verset Uthmani, et seulement elle', () => {
    expect(stripLeadingBasmala('بِسْمِ ٱللَّهِ ٱلرَّحْمَـٰنِ ٱلرَّحِيمِ الٓمٓ')).toBe('الٓمٓ');
    expect(stripLeadingBasmala('قُلْ هُوَ ٱللَّهُ أَحَدٌ')).toBe('قُلْ هُوَ ٱللَّهُ أَحَدٌ');
  });
});

describe('divisorPairs (décomposition du total)', () => {
  it('1026 (Basmala, Maghrébi) : tous les produits a × b, a croissant', () => {
    expect(divisorPairs(1026)).toEqual([
      [2, 513], [3, 342], [6, 171], [9, 114], [18, 57], [19, 54],
      [27, 38], [38, 27], [54, 19], [57, 18], [114, 9], [171, 6], [342, 3], [513, 2],
    ]);
  });
  it('carré parfait : la racine une seule fois ; premier ou < 4 : rien', () => {
    expect(divisorPairs(36)).toEqual([[2, 18], [3, 12], [4, 9], [6, 6], [9, 4], [12, 3], [18, 2]]);
    expect(divisorPairs(19)).toEqual([]);
    expect(divisorPairs(3)).toEqual([]);
  });
  it('concorde avec getFactorPairs, en plus rapide', () => {
    for (const n of [786, 1026, 5040, 9973, 4096]) {
      expect(divisorPairs(n)).toEqual(getFactorPairs(n).reverse());
    }
  });
});

describe('hamza isolée (ء)', () => {
  it('vaut 1 dans les deux systèmes, comme l’alif', async () => {
    const { abajadTextStats, getLetterValue } = await import('./abjad');
    expect(getLetterValue('ء', 'mashriqi')).toBe(1);
    expect(getLetterValue('ء', 'maghrebi')).toBe(1);
    // شَىْءٍ : ش + ي + ء
    expect(abajadTextStats('شَىْءٍ')).toMatchObject({ mash: 300 + 10 + 1, magh: 1000 + 10 + 1, letterCount: 3 });
    // ٱلسَّمَآءِ : ا ل س م ا ء
    expect(abajadTextStats('ٱلسَّمَآءِ').magh).toBe(1 + 30 + 300 + 40 + 1 + 1);
  });
  it('un système personnel copié garde ء = 1', async () => {
    const { valuesFrom } = await import('./abajadSystems');
    expect(valuesFrom('maghrebi')['ء']).toBe(1);
    expect(valuesFrom('mashriqi')['ء']).toBe(1);
  });
});

describe('hamzas ؤ et ئ', () => {
  it('valent 1 dans les deux systèmes', async () => {
    const { abajadTextStats } = await import('./abjad');
    expect(abajadTextStats('مُؤۡمِنُونَ').magh).toBe(40 + 1 + 40 + 50 + 6 + 50);
    expect(abajadTextStats('سَيِّئَةٗ').magh).toBe(300 + 10 + 1 + 5);
    expect(abajadTextStats('ئ').mash).toBe(1);
    const { valuesFrom } = await import('./abajadSystems');
    expect([valuesFrom('maghrebi')['ؤ'], valuesFrom('mashriqi')['ئ']]).toEqual([1, 1]);
  });
});
