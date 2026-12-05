// Écriture détachée (Al Qalam) : chaque lettre du texte est écrite isolée,
// autant de fois que sa valeur dans le tableau des lettres (abjad maghrébin,
// lib/abjad.js), puis toutes les lettres sont réunies, séparées par une espace.
// Ex. : الله → ا ×1, ل ×30, ل ×30, ه ×5 (66 lettres).
import { maghrebiAbjad } from './abjad';

// Taille d'une partie : ~2 caractères par lettre (lettre + espace), sous la
// limite d'export (MAX_EXPORT_CHARS = 2 000 000, lib/alqalamExport.js) et
// rendu PDF raisonnable sur téléphone (~150 pages A4). Une sourate plus
// longue est découpée en parties exportées une à une (Al-Baqara entière :
// ≈ 1 940 000 lettres → 7 parties). L'aperçu à l'écran reste tronqué
// (config.MAX_DOM_CHARS).
export const MAX_DETACHED_LETTERS = 300000;
// Plafond du texte entier (toutes parties) : Al-Baqara, la plus longue
// sourate, passe avec de la marge.
export const MAX_DETACHED_TOTAL = 3000000;

// Voyelles, tanwin, chadda, soukoun, alif suscrit et tatwil : ignorés.
const MARKS = /[ؐ-ًؚ-ٰٟۖ-ۭـ]/g;

// Variantes rencontrées dans les textes de sourates (graphie persane ou
// uthmani, ex. le ک que produit le nettoyage des sourates) : écrites et
// comptées comme la lettre arabe correspondante.
const ALIASES = { 'ک': 'ك', 'ی': 'ي', 'ے': 'ي', 'ھ': 'ه', 'ۃ': 'ة', 'ٱ': 'ا' };

/** Lettres reconnues du texte, dans l'ordre, avec leur valeur. */
export function detachedLetters(text) {
  const clean = String(text || '').normalize('NFC').replace(MARKS, '');
  const out = [];
  for (const raw of clean) {
    const letter = ALIASES[raw] || raw;
    const value = maghrebiAbjad[letter];
    if (value) out.push({ letter, value });
  }
  return out;
}

/** Total des lettres écrites (= somme des valeurs). */
export function detachedTotal(letters) {
  return letters.reduce((sum, l) => sum + l.value, 0);
}

/**
 * Découpe en parties de MAX_DETACHED_LETTERS lettres écrites au plus, sans
 * couper une lettre : [{ start, end, total }] (indices dans `letters`).
 */
export function splitDetachedParts(letters, max = MAX_DETACHED_LETTERS) {
  const parts = [];
  let start = 0;
  let total = 0;
  letters.forEach(({ value }, i) => {
    if (total + value > max && i > start) {
      parts.push({ start, end: i, total });
      start = i;
      total = 0;
    }
    total += value;
  });
  if (letters.length) parts.push({ start, end: letters.length, total });
  return parts;
}

/**
 * Texte détaché d'une partie (0 par défaut) : chaque lettre répétée selon sa
 * valeur, toutes séparées par une espace. Renvoie
 * { text, letters, total, parts, part } ou { error }.
 */
export function buildDetachedText(input, part = 0) {
  const letters = detachedLetters(input);
  if (!letters.length) return { error: 'empty' };
  const total = detachedTotal(letters);
  if (total > MAX_DETACHED_TOTAL) return { error: 'tooLong', total };
  const parts = splitDetachedParts(letters);
  const index = Math.min(Math.max(0, part | 0), parts.length - 1);
  const { start, end } = parts[index];
  const text = letters.slice(start, end).map(({ letter, value }) => Array(value).fill(letter).join(' ')).join(' ');
  return { text, letters, total, parts, part: index };
}

export const DETACHED_ERRORS = {
  empty: 'Aucune lettre arabe reconnue dans le texte.',
  tooLong: `Texte trop long : plus de ${MAX_DETACHED_TOTAL.toLocaleString('fr-FR')} lettres à écrire. Raccourcissez-le.`,
};
