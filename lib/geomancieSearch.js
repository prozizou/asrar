// lib/geomancieSearch.js — Recherche d'un mot dans toutes les interprétations
// d'un thème géomantique (logique PURE, testée). Pour chacune des 16 maisons on
// parcourt la Parole et le Secret final, plus l'interprétation propre du Juge
// (M15) et de la Sentence (M16), et on renvoie les phrases qui contiennent le
// terme, avec la position des occurrences pour les surligner.
//
// Comparaison insensible à la casse et aux accents : « maladie », « MALADIE »
// et « maladié » trouvent la même chose ; « mal » trouve aussi « maladie ».

import { houseModalData } from './geomancie';
import { splitSentences } from './readableText';

export const MIN_QUERY_LENGTH = 2;

/** Forme comparable d'un caractère (minuscule, sans accent, œ → oe). */
function foldChar(ch) {
  const lower = ch.toLowerCase();
  if (lower === 'œ') return 'oe';
  if (lower === 'æ') return 'ae';
  return lower.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

/** Texte « plié » + correspondance position pliée → position d'origine. */
function fold(text) {
  let folded = '';
  const map = [];
  for (let i = 0; i < text.length; i++) {
    const f = foldChar(text[i]);
    for (let k = 0; k < f.length; k++) map.push(i);
    folded += f;
  }
  map.push(text.length);
  return { folded, map };
}

export function normalizeQuery(query) {
  return fold(String(query == null ? '' : query).replace(/\s+/g, ' ').trim()).folded;
}

/**
 * Occurrences du terme dans le texte, en positions du texte d'origine.
 * @returns {Array<[number, number]>} paires [début, fin) sans chevauchement
 */
export function findRanges(text, query) {
  const q = normalizeQuery(query);
  if (q.length < MIN_QUERY_LENGTH) return [];
  const source = String(text == null ? '' : text);
  const { folded, map } = fold(source);
  /** @type {Array<[number, number]>} */
  const out = [];
  let from = 0;
  for (;;) {
    const at = folded.indexOf(q, from);
    if (at < 0) break;
    const end = at + q.length;
    out.push([map[at], map[end - 1] + 1]);
    from = end;
  }
  return out;
}

/** Découpe le texte en morceaux { text, hit } pour l'affichage surligné. */
export function highlightParts(text, query) {
  const source = String(text == null ? '' : text);
  const ranges = findRanges(source, query);
  if (!ranges.length) return [{ text: source, hit: false }];
  const parts = [];
  let pos = 0;
  for (const [start, end] of ranges) {
    if (start > pos) parts.push({ text: source.slice(pos, start), hit: false });
    parts.push({ text: source.slice(start, end), hit: true });
    pos = end;
  }
  if (pos < source.length) parts.push({ text: source.slice(pos), hit: false });
  return parts;
}

/** Blocs lisibles d'une maison, dans l'ordre de la fenêtre de détail. */
function houseBlocks(d) {
  const blocks = [];
  if (d.kind === 'judge' && d.data) blocks.push({ label: 'Interprétation du Juge', entry: d.data });
  if (d.kind === 'sentence' && d.data) blocks.push({ label: 'Interprétation de la Sentence', entry: d.data });
  if (d.step1Data) blocks.push({ label: 'Parole', entry: d.step1Data });
  if (d.step2Data) blocks.push({ label: 'Secret final', entry: d.step2Data });
  return blocks;
}

/**
 * Cherche le terme dans toutes les interprétations du thème.
 * @param {number[][]} houses les 16 figures de l'écu
 * @param {Array<{titre?: string, domaine?: string, interpretation?: string}>} fbData
 * @param {string} query
 * @returns {{ total: number, houses: Array<{ houseIndex: number, houseName: string, figure: string,
 *   hits: Array<{ block: string, titre: string, field: 'domaine'|'interpretation', text: string, ranges: Array<[number, number]> }> }> }}
 */
export function searchThemeInterpretations(houses, fbData, query) {
  const result = { total: 0, houses: [] };
  if (normalizeQuery(query).length < MIN_QUERY_LENGTH) return result;
  if (!Array.isArray(houses) || houses.length < 16 || !Array.isArray(fbData) || !fbData.length) return result;

  for (let i = 0; i < 16; i++) {
    const d = houseModalData(i, houses, fbData);
    const hits = [];
    for (const { label, entry } of houseBlocks(d)) {
      const titre = String(entry.titre || '');
      const domaine = String(entry.domaine || '');
      const domaineRanges = findRanges(domaine, query);
      if (domaineRanges.length) {
        hits.push({ block: label, titre, field: 'domaine', text: domaine, ranges: domaineRanges });
      }
      for (const sentence of splitSentences(entry.interpretation)) {
        const ranges = findRanges(sentence, query);
        if (ranges.length) hits.push({ block: label, titre, field: 'interpretation', text: sentence, ranges });
      }
    }
    if (hits.length) {
      result.houses.push({ houseIndex: i, houseName: d.houseName, figure: d.cleanName, hits });
      result.total += hits.reduce((n, h) => n + h.ranges.length, 0);
    }
  }
  return result;
}
