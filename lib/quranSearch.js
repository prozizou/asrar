// Recherche dans le Coran par valeur abjad (PM) — module Abajad, page
// app/abajad/recherche : tous les mots, tronçons de verset (suites de mots
// consécutives d'un même verset), versets entiers et sourates entières dont
// la valeur, dans le système choisi, est égale au nombre saisi.
//
// Tronçons COMPLETS seulement : un tronçon commence au début du verset ou
// juste après un signe de pause (waqf) et s'arrête à la fin du verset ou sur
// un signe de pause. Signes retenus : ۖ (sali), ۗ (qili), ۘ (lazim),
// ۚ (jaiz), ۛ (mu'anaqa). Pas ۙ (« ne pas s'arrêter ») ni ۜ (saktah, simple
// respiration). Le signe est collé au mot ou en est séparé par une espace
// selon la source du texte : les deux cas sont reconnus.
//
// L'index (buildQuranIndex) découpe une fois le texte Uthmani en mots ; les
// valeurs de chaque mot sont calculées puis gardées par système. Les
// tronçons se trouvent en O(mots) par verset avec des sommes préfixes.
import { normalizeArabic, getLetterValue } from './abjad';
import { systemTotal } from './abajadSystems';
import { surahText } from './quranStats';

export const WAQF_STOP = /[\u06D6\u06D7\u06D8\u06DA\u06DB]/;

// verses: [{ surah, surahName, englishName, ayah, global, tokens: string[], wordTokens: number[], words: string[], stops: boolean[] }]
// stops[k] : pause possible après le k-ième mot (signe de waqf).
// tokens = texte découpé en conservant les espaces (pour surligner) ;
// wordTokens[k] = indice dans tokens du k-ième mot ; words[k] = mot brut.
export function buildQuranIndex(surahs, { withBasmala = false } = {}) {
  const verses = [];
  let global = 0;
  for (const surah of surahs || []) {
    for (const a of surah.ayahs || []) {
      global += 1;
      let text = String(a.text || '').replace(/\uFEFF/g, '');
      if (a.numberInSurah === 1) text = surahText({ number: surah.number, ayahs: [a] }, withBasmala);
      const tokens = text.split(/(\s+)/).filter((t) => t !== '');
      const wordTokens = [];
      const words = [];
      const stops = [];
      tokens.forEach((t, i) => {
        if (/\s/.test(t)) return;
        if (normalizeArabic(t)) {
          wordTokens.push(i);
          words.push(t);
          stops.push(WAQF_STOP.test(t));
        } else if (WAQF_STOP.test(t) && stops.length) {
          stops[stops.length - 1] = true; // signe isolé : pause après le mot précédent
        }
      });
      verses.push({
        surah: surah.number, surahName: surah.name, englishName: surah.englishName,
        ayah: a.numberInSurah, global: Number.isInteger(a.number) ? a.number : global,
        tokens, wordTokens, words, stops,
      });
    }
  }
  return { verses, cache: new Map() };
}

function builtinValue(word, table) {
  let v = 0;
  for (const ch of normalizeArabic(word)) v += getLetterValue(ch, table);
  return v;
}

// Valeurs de tous les mots pour un système : 'mash', 'magh' ou { id, values }.
function wordValues(index, system) {
  const key = typeof system === 'string' ? system : 'custom:' + system.id + ':' + JSON.stringify(system.values);
  if (index.cache.has(key)) return index.cache.get(key);
  const valueOf =
    system === 'mash' ? (w) => builtinValue(w, 'mashriqi')
      : system === 'magh' ? (w) => builtinValue(w, 'maghrebi')
        : (w) => systemTotal(w, system.values);
  const perVerse = index.verses.map((v) => v.words.map(valueOf));
  index.cache.set(key, perVerse);
  return perVerse;
}

// Résultat : {
//   words:    [{ v: indice du verset, idx: [indices de mots] }]  (un verset, ses mots trouvés)
//   wordForms:[{ form, count }]  (formes distinctes, par fréquence)
//   wordHits: nombre total d'occurrences
//   segments: [{ v, from, to }]  (≥ 2 mots, complets entre deux pauses, pas le verset entier)
//   verses:   [v]
//   surahs:   [{ number, name, englishName }]
// }
/**
 * @param {any} index
 * @param {number} target
 * @param {'mash' | 'magh' | { id: string, values: Record<string, number> }} [system]
 */
export function searchQuranByValue(index, target, system = 'magh') {
  const goal = Math.trunc(Number(target));
  const empty = { words: [], wordForms: [], wordHits: 0, segments: [], verses: [], surahs: [] };
  if (!index || !Number.isFinite(goal) || goal <= 0) return empty;
  const values = wordValues(index, system);
  const out = { ...empty, words: [], segments: [], verses: [], surahs: [] };
  const forms = new Map();
  const surahTotals = new Map();

  index.verses.forEach((verse, v) => {
    const vals = values[v];
    const n = vals.length;
    const idx = [];
    for (let k = 0; k < n; k++) {
      if (vals[k] === goal) {
        idx.push(k);
        const form = normalizeArabic(verse.words[k]);
        forms.set(form, (forms.get(form) || 0) + 1);
      }
    }
    if (idx.length) {
      out.words.push({ v, idx });
      out.wordHits += idx.length;
    }
    // Sommes préfixes : tronçon [from, to] ⇔ prefix[to+1] − prefix[from] = goal.
    // Seuls les débuts (0 ou après une pause) sont enregistrés, et seules les
    // fins (dernier mot ou pause) sont retenues : tronçons complets.
    const stops = verse.stops || [];
    let sum = 0;
    const seen = new Map([[0, [0]]]);
    for (let k = 0; k < n; k++) {
      sum += vals[k];
      const canEnd = k === n - 1 || !!stops[k];
      const starts = canEnd ? seen.get(sum - goal) : null;
      if (starts) {
        for (const from of starts) {
          const to = k;
          const whole = from === 0 && to === n - 1;
          if (to - from >= 1 && !whole) out.segments.push({ v, from, to });
        }
      }
      if (stops[k] && k < n - 1) {
        const list = seen.get(sum);
        if (list) list.push(k + 1);
        else seen.set(sum, [k + 1]);
      }
    }
    if (n && sum === goal) out.verses.push(v);
    surahTotals.set(verse.surah, (surahTotals.get(verse.surah) || 0) + sum);
  });

  for (const [number, total] of surahTotals) {
    if (total === goal) {
      const first = index.verses.find((x) => x.surah === number);
      out.surahs.push({ number, name: first.surahName, englishName: first.englishName });
    }
  }
  out.wordForms = [...forms.entries()].map(([form, count]) => ({ form, count })).sort((a, b) => b.count - a.count);
  return out;
}
