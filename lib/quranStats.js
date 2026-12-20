// Statistiques du Coran entier, sourate par sourate (module Abajad, page
// app/abajad/coran) : versets, mots, lettres et valeurs abjad (Mashreqi,
// Maghrébi et systèmes personnels), à partir du texte Uthmani de
// lib/quranUthmani.js. La Basmala que ce texte place en tête du verset 1 des
// sourates 2 à 114 (sauf 9) n'est comptée que sur demande : elle ne fait
// partie d'aucun verset de ces sourates (dans la Fatiha, elle est le verset 1).
import { abajadTextStats, stripLeadingBasmala } from './abjad';
import { systemTotal } from './abajadSystems';

export function surahText(surah, withBasmala = false) {
  return (surah.ayahs || [])
    .map((a) => {
      const text = String(a.text || '').replace(/\uFEFF/g, '');
      return a.numberInSurah === 1 && surah.number !== 1 && !withBasmala ? stripLeadingBasmala(text) : text;
    })
    .join(' ');
}

// Détail verset par verset d'une sourate : numéro dans la sourate, rang dans
// le Coran (1 à 6 236), mots, lettres et valeurs abjad. `firstGlobal` = rang
// du premier verset, quand la source ne le donne pas (champ `number`).
/**
 * @param {any} surah
 * @param {{ withBasmala?: boolean, systems?: { values: Record<string, number> }[], firstGlobal?: number }} [options]
 */
export function ayahStats(surah, { withBasmala = false, systems = [], firstGlobal = 1 } = {}) {
  return (surah.ayahs || []).map((a, i) => {
    let text = String(a.text || '').replace(/\uFEFF/g, '');
    if (a.numberInSurah === 1 && surah.number !== 1 && !withBasmala) text = stripLeadingBasmala(text);
    const s = abajadTextStats(text);
    return {
      numberInSurah: a.numberInSurah,
      globalNumber: Number.isInteger(a.number) ? a.number : firstGlobal + i,
      text,
      wordCount: s.wordCount,
      letterCount: s.letterCount,
      mash: s.mash,
      magh: s.magh,
      custom: systems.map((sys) => systemTotal(text, sys.values)),
    };
  });
}

// Le nombre 19 (lettres de la Basmala) : les valeurs qui en sont multiples
// sont mises en évidence, comme dans les tables traditionnelles.
export const isMultipleOf19 = (n) => Number.isInteger(n) && n > 0 && n % 19 === 0;

// [{ number, name, englishName, ayahCount, wordCount, letterCount, mash, magh, custom: [totaux] }]
// et le total du Coran entier (même forme, number 0).
/**
 * @param {any[]} surahs
 * @param {{ withBasmala?: boolean, systems?: { values: Record<string, number> }[] }} [options]
 */
export function quranStats(surahs, { withBasmala = false, systems = [] } = {}) {
  const rows = (surahs || []).map((surah) => {
    const text = surahText(surah, withBasmala);
    const s = abajadTextStats(text);
    return {
      number: surah.number,
      name: surah.name,
      englishName: surah.englishName,
      ayahCount: (surah.ayahs || []).length,
      wordCount: s.wordCount,
      letterCount: s.letterCount,
      mash: s.mash,
      magh: s.magh,
      custom: systems.map((sys) => systemTotal(text, sys.values)),
    };
  });
  const total = rows.reduce(
    (acc, r) => ({
      ...acc,
      ayahCount: acc.ayahCount + r.ayahCount,
      wordCount: acc.wordCount + r.wordCount,
      letterCount: acc.letterCount + r.letterCount,
      mash: acc.mash + r.mash,
      magh: acc.magh + r.magh,
      custom: acc.custom.map((v, i) => v + r.custom[i]),
    }),
    { number: 0, name: 'القرآن الكريم', englishName: 'Coran entier', ayahCount: 0, wordCount: 0, letterCount: 0, mash: 0, magh: 0, custom: systems.map(() => 0) },
  );
  return { rows, total };
}
