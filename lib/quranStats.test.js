import { describe, it, expect } from 'vitest';
import { quranStats, surahText } from './quranStats';
import { valuesFrom } from './abajadSystems';

// Extraits du texte Uthmani tel que le renvoie la source (Basmala en tête du
// verset 1 des sourates 2 à 114, sauf 9).
const BASMALA = 'بِسْمِ ٱللَّهِ ٱلرَّحْمَـٰنِ ٱلرَّحِيمِ';
const FATIHA = {
  number: 1, name: 'سُورَةُ ٱلْفَاتِحَةِ', englishName: 'Al-Faatiha',
  ayahs: [
    BASMALA,
    'ٱلْحَمْدُ لِلَّهِ رَبِّ ٱلْعَـٰلَمِينَ',
    'ٱلرَّحْمَـٰنِ ٱلرَّحِيمِ',
    'مَـٰلِكِ يَوْمِ ٱلدِّينِ',
    'إِيَّاكَ نَعْبُدُ وَإِيَّاكَ نَسْتَعِينُ',
    'ٱهْدِنَا ٱلصِّرَٰطَ ٱلْمُسْتَقِيمَ',
    'صِرَٰطَ ٱلَّذِينَ أَنْعَمْتَ عَلَيْهِمْ غَيْرِ ٱلْمَغْضُوبِ عَلَيْهِمْ وَلَا ٱلضَّآلِّينَ',
  ].map((text, i) => ({ numberInSurah: i + 1, text })),
};
const IKHLAS = {
  number: 112, name: 'سُورَةُ ٱلْإِخْلَاصِ', englishName: 'Al-Ikhlaas',
  ayahs: [
    '\uFEFF' + BASMALA + ' قُلْ هُوَ ٱللَّهُ أَحَدٌ',
    'ٱللَّهُ ٱلصَّمَدُ',
    'لَمْ يَلِدْ وَلَمْ يُولَدْ',
    'وَلَمْ يَكُن لَّهُۥ كُفُوًا أَحَدٌۢ',
  ].map((text, i) => ({ numberInSurah: i + 1, text })),
};

describe('quranStats', () => {
  it('Fatiha : 7 versets, 29 mots, 139 lettres, 10 143 (Mashreqi) et 9 183 (Maghrébi)', () => {
    const { rows } = quranStats([FATIHA]);
    expect(rows[0]).toMatchObject({ number: 1, ayahCount: 7, wordCount: 29, letterCount: 139, mash: 10143, magh: 9183 });
  });

  it('la Basmala en tête d’une autre sourate n’est comptée que sur demande', () => {
    expect(surahText(IKHLAS)).toBe('قُلْ هُوَ ٱللَّهُ أَحَدٌ ٱللَّهُ ٱلصَّمَدُ لَمْ يَلِدْ وَلَمْ يُولَدْ وَلَمْ يَكُن لَّهُۥ كُفُوًا أَحَدٌۢ');
    const without = quranStats([IKHLAS]).rows[0];
    const withB = quranStats([IKHLAS], { withBasmala: true }).rows[0];
    expect(without.wordCount).toBe(15);
    expect(withB.wordCount).toBe(19);
    expect(withB.mash - without.mash).toBe(786);
    expect(withB.magh - without.magh).toBe(1026);
  });

  it('total du Coran = somme des sourates, systèmes personnels compris', () => {
    const { rows, total } = quranStats([FATIHA, IKHLAS], { systems: [{ values: valuesFrom('maghrebi') }] });
    expect(total.ayahCount).toBe(11);
    expect(total.mash).toBe(rows[0].mash + rows[1].mash);
    expect(total.custom).toEqual([total.magh]);
  });
});
