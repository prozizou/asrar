import { describe, it, expect } from 'vitest';
import { buildQuranIndex, searchQuranByValue } from './quranSearch';
import { valuesFrom } from './abajadSystems';
import { abajadTextStats } from './abjad';

const BASMALA = 'بِسْمِ ٱللَّهِ ٱلرَّحْمَـٰنِ ٱلرَّحِيمِ';
const SURAHS = [
  { number: 1, name: 'الفاتحة', englishName: 'Al-Faatiha', ayahs: [
    { numberInSurah: 1, text: BASMALA },
    { numberInSurah: 2, text: 'ٱلْحَمْدُ لِلَّهِ رَبِّ ٱلْعَـٰلَمِينَ' },
  ] },
  { number: 22, name: 'الحج', englishName: 'Al-Hajj', ayahs: [
    { numberInSurah: 1, text: BASMALA + ' إِنَّ ٱللَّهَ يُدْخِلُ ٱلَّذِينَ ءَامَنُوا۟' },
    { numberInSurah: 2, text: 'يَدْخُلُ يَدْخُلُ ۚ فَصَدَقَتْ' },
  ] },
];

describe('searchQuranByValue', () => {
  const index = buildQuranIndex(SURAHS);

  it('trouve les mots de valeur 644 (Maghrébi) : يدخل, فصدقت — signes de pause ignorés', () => {
    const r = searchQuranByValue(index, 644, 'magh');
    expect(r.wordHits).toBe(4);
    expect(r.words.map((w) => [index.verses[w.v].surah, index.verses[w.v].ayah, w.idx])).toEqual([[22, 1, [2]], [22, 2, [0, 1, 2]]]);
    expect(r.wordForms).toEqual([{ form: 'يدخل', count: 3 }, { form: 'فصدقت', count: 1 }]);
  });

  it('versets entiers, sourates entières et tronçons (≥ 2 mots, pas le verset entier)', () => {
    expect(searchQuranByValue(index, 786, 'mash').verses.map((v) => index.verses[v].ayah)).toEqual([1]);
    // « ٱللَّهِ ٱلرَّحْمَـٰنِ » = 66 + 329 = 395 : tronçon du verset 1 de la Fatiha.
    const seg = searchQuranByValue(index, 395, 'mash').segments;
    expect(seg).toContainEqual({ v: 0, from: 1, to: 2 });
    const fatiha = 786 + abajadTextStats('ٱلْحَمْدُ لِلَّهِ رَبِّ ٱلْعَـٰلَمِينَ').mash;
    expect(searchQuranByValue(index, fatiha, 'mash').surahs.map((s) => s.number)).toEqual([1]);
  });

  it('la Basmala de tête n’est cherchée que sur demande', () => {
    expect(index.verses[2].words).toHaveLength(5);
    expect(buildQuranIndex(SURAHS, { withBasmala: true }).verses[2].words).toHaveLength(9);
  });

  it('système personnel : ة et ئ gardent leur propre valeur', () => {
    const sys = { id: 's', values: { ...valuesFrom('maghrebi'), 'ت': 400 } };
    expect(searchQuranByValue(index, 644, sys).wordHits).toBe(4);
    expect(searchQuranByValue(index, 0, 'magh').wordHits).toBe(0);
  });
});

