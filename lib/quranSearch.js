// Recherche dans le Coran par valeur abjad (PM) — module Abajad, page
// app/abajad/recherche : tous les mots, tronçons de verset (suites de mots
// consécutives d'un même verset), versets entiers et sourates entières dont
// la valeur, dans le système choisi, est égale au nombre saisi.
//
// Tronçons : uniquement des tronçons COMPLETS. Un tronçon commence au début
// du verset, juste après un signe de pause (waqf) ou sur un mot de liaison
// (أدوات الربط : وَ، فَ، ثُمَّ، أَوْ، بَلْ، لَٰكِنْ، حَتَّىٰ، إِنْ، إِذَا،
// لَوْ، إِذْ، إِنَّ، أَنَّ، إِلَّا، كَمَا…), et s'arrête sur une pause, juste
// avant le mot de liaison suivant ou à la fin du verset (ex. 832 →
// « وَأَلْقَيْتُ عَلَيْكَ مَحَبَّةً مِّنِّى » | « وَلِتُصْنَعَ … », 20:39).
// Jamais de tronçon commencé ou arrêté au milieu d'une proposition.
// Signes de pause retenus : ۖ (sali), ۗ (qili), ۘ (lazim),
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

// Conjonction « وَ » : mot écrit وَ (wâw + fatha) suivi d'au moins deux
// lettres. Les mots fréquents dont le wâw est une lettre de la racine
// (وَعَدَ promettre, وَحْدَهُ seul, وَلِيّ allié, وَلَد enfant, وَجْه visage,
// وَرَاء derrière, وَيْل malheur…) ne sont pas des liaisons.
const WAW_ROOT_WORDS = new Set([
  'وعد', 'وعده', 'وعدا', 'وعدنا', 'وعدكم', 'وعدهم', 'وعدتنا', 'وعدتهم',
  'وحده', 'وحد', 'ولي', 'وليا', 'وليه', 'وليكم', 'وليهم', 'ولد', 'ولدا', 'ولده', 'ولدت',
  'وجه', 'وجهه', 'وجهك', 'وجهي', 'وجوه', 'وجوههم', 'وجوهكم', 'وراء', 'ورائهم', 'ورائه', 'ورائي',
  'ويل', 'ويلك', 'ويلكم', 'ويلنا', 'ويلتي', 'ويلتنا', 'وزر', 'وزرك', 'وازره', 'وزره', 'وزرها', 'وسع', 'وسعها', 'وسعت',
  'وكيل', 'وكيلا', 'وقت', 'وقتها', 'ودا', 'وجد', 'وجدنا', 'وجدوا', 'وجدها', 'وجدك', 'وضع', 'وضعت', 'وضعتها',
  'وقع', 'وقعت', 'وصي', 'وصينا', 'وهب', 'وهبنا', 'وهن', 'ورث', 'ورثه', 'وقف', 'وقفوا', 'وفد', 'وفدا', 'ولج', 'واد', 'وادي',
]);

export function isWawLink(word) {
  if (!/^\u0648\u064E/.test(String(word || '').replace(/\u0640/g, ''))) return false;
  const bare = normalizeArabic(word);
  return bare.length >= 3 && !WAW_ROOT_WORDS.has(bare);
}

// Squelette d'un mot : lettres seules, hamzas (أ إ ؤ ئ) gardées pour
// distinguer إِنْ / أَنْ ; ٱ et آ → ا, ى → ي.
export function skeleton(word) {
  return String(word || '')
    .replace(/ٱ/g, 'ا')
    .replace(/آ/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/[^\u0621-\u063A\u0641-\u064A]/g, '');
}

// Mots de liaison isolés (squelettes). مَنْ / مَا : seulement avec fatha
// (مِنْ « de » n'en est pas un), vérifié à part.
const LINK_WORDS = new Set([
  'ثم', 'أو', 'أم', 'بل', 'لكن', 'حتي', 'أي', 'أما', 'لأن', 'بما', 'لكي', 'كي', 'لذلك', 'إذا', 'إذن',
  'فلذلك', 'إن', 'لو', 'لولا', 'مهما', 'إذ', 'حين', 'حينئذ', 'قبل', 'بعد', 'يومئذ', 'كلما', 'بينما',
  'أن', 'كأن', 'كأنما', 'أنما', 'إنما', 'كما', 'ألا', 'غير', 'إلا', 'مع', 'كذلك', 'مثل',
]);
// إِنَّ، أَنَّ، كَأَنَّ، لَٰكِنَّ suivis d'un pronom : إِنَّهُ، أَنَّهُمْ، إِنَّا…
const LINK_PRONOUN_BASES = ['إن', 'أن', 'كأن', 'لكن'];
const PRONOUNS = ['ه', 'ها', 'هم', 'هما', 'هن', 'ك', 'كم', 'كما', 'كن', 'ي', 'ني', 'نا', 'ا'];

// Mots dont le فَ est une lettre de la racine alors que le reste du mot
// existe aussi seul dans le Coran (فَضْل → ضل…).
const FA_ROOT_WORDS = new Set([
  'فضل', 'فضله', 'فضلا', 'فوق', 'فوقهم', 'فوقكم', 'فوقها', 'فريق', 'فريقا', 'فعل', 'فعلوه', 'فعلت', 'فعلتم',
  'فرح', 'فرحوا', 'فرحون', 'فتح', 'فتحنا', 'فتحا', 'فصل', 'فصلنا', 'فرض', 'فاز', 'فقير', 'فقيرا', 'فرد', 'فردا',
  'فتنه', 'فتنا', 'فرق', 'فرقوا', 'فطر', 'فاطر', 'فالق', 'فساد', 'فسادا', 'فخور', 'فراغ', 'فرعون', 'فلك', 'فئه',
]);

// vocab : squelettes de tous les mots du Coran (pour reconnaître فَ + mot).
export function isLinkWord(word, vocab) {
  const raw = String(word || '').replace(/\u0640/g, '');
  const sk = skeleton(raw);
  if (sk.length < 1) return false;
  if (isWawLink(raw)) return true;
  if (/^\u0641\u064E/.test(raw)) {
    const rest = sk.slice(1);
    if (sk.length >= 3 && !FA_ROOT_WORDS.has(sk) && (!vocab || vocab.has(rest) || LINK_WORDS.has(rest))) return true;
  }
  if (LINK_WORDS.has(sk)) return true;
  if ((sk === 'من' || sk === 'ما') && /^\u0645\u0651?\u064E/.test(raw)) return true;
  return LINK_PRONOUN_BASES.some((b) => sk.startsWith(b) && PRONOUNS.includes(sk.slice(b.length)));
}

// verses: [{ surah, surahName, englishName, ayah, global, tokens: string[], wordTokens: number[], words: string[], stops: boolean[], links: boolean[] }]
// stops[k] : pause possible après le k-ième mot (signe de waqf) ;
// links[k] : le k-ième mot est (ou commence par) un mot de liaison.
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
        /** @type {boolean[]} mots reliés (calculé après la boucle) */
        links: [],
        surah: surah.number, surahName: surah.name, englishName: surah.englishName,
        ayah: a.numberInSurah, global: Number.isInteger(a.number) ? a.number : global,
        tokens, wordTokens, words, stops,
      });
    }
  }
  const vocab = new Set();
  for (const v of verses) for (const w of v.words) vocab.add(skeleton(w));
  for (const v of verses) v.links = v.words.map((w) => isLinkWord(w, vocab));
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
//   segments: [{ v, from, to }]  (≥ 2 mots, complets entre deux limites, pas le verset entier)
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
    // Seuls les débuts (0, après une pause, ou sur un mot de liaison) sont
    // enregistrés, et seules les fins sur une limite (pause, dernier mot,
    // avant un mot de liaison) sont retenues.
    const stops = verse.stops || [];
    const links = verse.links || [];
    let sum = 0;
    const seen = new Map([[0, [0]]]);
    for (let k = 0; k < n; k++) {
      sum += vals[k];
      const canEnd = k === n - 1 || !!stops[k] || !!links[k + 1];
      const starts = canEnd ? seen.get(sum - goal) : null;
      if (starts) {
        for (const from of starts) {
          const to = k;
          const whole = from === 0 && to === n - 1;
          if (to - from >= 1 && !whole) out.segments.push({ v, from, to });
        }
      }
      if (k < n - 1 && (stops[k] || links[k + 1])) {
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
