import { describe, it, expect } from 'vitest';
import { buildQuranIndex, searchQuranByValue, isWawLink, isLinkWord } from './quranSearch';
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
    // « ٱللَّهِ ٱلرَّحْمَـٰنِ » = 66 + 329 = 395 : coupé au milieu du verset,
    // sans signe de pause → tronçon incomplet, non retenu.
    expect(searchQuranByValue(index, 395, 'mash')).toMatchObject({ segments: [] });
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

describe('tronçons complets seulement (entre deux signes de pause)', () => {
  const index = buildQuranIndex(SURAHS);

  it('signe isolé (ۚ séparé par une espace) : du début du verset à la pause', () => {
    expect(index.verses[3].stops).toEqual([false, true, false]);
    // يدخل يدخل = 1288 : [0, 1] complet ; [1, 2] commence au milieu → exclu.
    expect(searchQuranByValue(index, 1288, 'magh')).toMatchObject({ segments: [{ v: 3, from: 0, to: 1 }] });
  });

  it('signe collé au mot (autre source du texte) ; ۙ et ۜ ne sont pas des pauses', () => {
    const idx = buildQuranIndex([{ number: 2, name: 'البقرة', englishName: 'Al-Baqara', ayahs: [
      { numberInSurah: 2, text: 'يَدْخُلُ يَدْخُلُۚ يَدْخُلُ يَدْخُلُ يَدْخُلُۙ يَدْخُلُ يَدْخُلُۜ يَدْخُلُ' },
    ] }]);
    expect(idx.verses[0].stops).toEqual([false, true, false, false, false, false, false, false]);
    const r = searchQuranByValue(idx, 644 * 2, 'magh').segments;
    expect(r).toEqual([{ v: 0, from: 0, to: 1 }]); // jamais au milieu, même avec ۙ / ۜ
    // Après la pause jusqu'à la fin du verset : 6 mots.
    expect(searchQuranByValue(idx, 644 * 6, 'magh')).toMatchObject({ segments: [{ v: 0, from: 2, to: 7 }] });
    // Le verset entier reste dans « versets », pas dans les tronçons.
    expect(searchQuranByValue(idx, 644 * 8, 'magh')).toMatchObject({ segments: [], verses: [0] });
  });

  it('20:39 : « وَأَلْقَيْتُ عَلَيْكَ مَحَبَّةً مِّنِّى » (832) est complet grâce à la liaison وَ', () => {
    const idx = buildQuranIndex([{ number: 20, name: 'طه', englishName: 'Taha', ayahs: [{ numberInSurah: 39,
      text: 'أَنِ ٱقْذِفِيهِ فِى ٱلتَّابُوتِ فَٱقْذِفِيهِ فِى ٱلْيَمِّ فَلْيُلْقِهِ ٱلْيَمُّ بِٱلسَّاحِلِ يَأْخُذْهُ عَدُوٌّ لِّى وَعَدُوٌّ لَّهُۥ ۚ وَأَلْقَيْتُ عَلَيْكَ مَحَبَّةً مِّنِّى وَلِتُصْنَعَ عَلَىٰ عَيْنِىٓ' }] }]);
    for (const sys of ['mash', 'magh']) {
      expect(searchQuranByValue(idx, 832, sys).segments).toContainEqual({ v: 0, from: 15, to: 18 });
    }
    // « وَعَدُوٌّ » (et un ennemi) est une liaison.
    expect(idx.verses[0].links[13]).toBe(true);
  });

  it('wâw de la racine (وَعَدَ, وَحْدَهُ, وَجْه) : pas une liaison', () => {
    expect(['وَعَدَ', 'وَحۡدَهُۥ', 'وَجۡهَ', 'وَلَدٗا', 'وَيۡلٞ'].map(isWawLink)).toEqual([false, false, false, false, false]);
    expect(['وَٱللَّهُ', 'وَلَا', 'وَجَعَلۡنَا', 'وَعَدُوّٞ', 'وَلِتُصۡنَعَ'].map(isWawLink)).toEqual([true, true, true, true, true]);
    // وُ (damma), وِ ou un mot trop court : non
    expect(['وُجُوهٞ', 'وَهُ'].map(isWawLink)).toEqual([false, false]);
  });

  it('mots de liaison : فَ، ثُمَّ، أَوْ، إِنَّ… ; مِنْ « de » n’en est pas un', () => {
    const vocab = new Set(['إن', 'قال', 'لا']);
    expect(['فَإِنَّ', 'فَقَالَ', 'ثُمَّ', 'أَوۡ', 'بَلۡ', 'إِذَا', 'إِلَّآ', 'حَتَّىٰ', 'إِنَّهُۥ', 'أَنَّهُمۡ', 'لَٰكِنَّ', 'مَن', 'مَّا', 'كَمَا', 'يَوۡمَئِذٖ']
      .map((w) => isLinkWord(w, vocab))).toEqual(Array(15).fill(true));
    expect(['مِنۡ', 'فَضۡلِ', 'فَوۡقَ', 'ٱللَّهُ', 'قَالَ', 'فَلۡيُلۡقِهِ', 'عَلَيۡكَ']
      .map((w) => isLinkWord(w, vocab))).toEqual(Array(7).fill(false));
  });

  it('un tronçon ne s’arrête jamais au milieu d’une proposition', () => {
    const idx = buildQuranIndex([{ number: 6, name: 'الأنعام', englishName: 'Al-An\'aam', ayahs: [
      { numberInSurah: 14, text: 'يَدْخُلُ يَدْخُلُ ثُمَّ يَدْخُلُ يَدْخُلُ' },
    ] }]);
    expect(idx.verses[0].links).toEqual([false, false, true, false, false]);
    expect(searchQuranByValue(idx, 1288, 'magh').segments).toEqual([{ v: 0, from: 0, to: 1 }]);
    // ثُمَّ يَدْخُلُ (sans le dernier mot) : arrêté en cours → exclu.
    expect(searchQuranByValue(idx, 540 + 644, 'magh').segments).toEqual([]);
    // ثُمَّ يَدْخُلُ يَدْخُلُ (jusqu'à la fin) : complet.
    expect(searchQuranByValue(idx, 540 + 1288, 'magh').segments).toEqual([{ v: 0, from: 2, to: 4 }]);
  });
});
