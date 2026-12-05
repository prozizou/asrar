// Écriture détachée (Al Qalam) : chaque lettre du texte est écrite isolée,
// autant de fois que sa valeur dans le tableau des lettres (abjad maghrébin,
// lib/abjad.js), puis toutes les lettres sont réunies, séparées par une espace.
// Ex. : الله → ا ×1, ل ×30, ل ×30, ه ×5 (66 lettres).
import { maghrebiAbjad } from './abjad';

// Plafond : ~2 caractères par lettre (lettre + espace), sous la limite
// d'export (MAX_EXPORT_CHARS = 2 000 000, lib/alqalamExport.js). Une sourate
// comme Al-Waqi'a (≈ 137 000 lettres détachées) passe ; l'aperçu à l'écran
// reste de toute façon tronqué (config.MAX_DOM_CHARS).
export const MAX_DETACHED_LETTERS = 300000;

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
 * Texte détaché : chaque lettre répétée selon sa valeur, toutes séparées
 * par une espace. Renvoie { text, letters, total } ou { error }.
 */
export function buildDetachedText(input) {
  const letters = detachedLetters(input);
  if (!letters.length) return { error: 'empty' };
  const total = detachedTotal(letters);
  if (total > MAX_DETACHED_LETTERS) return { error: 'tooLong', total };
  const text = letters.map(({ letter, value }) => Array(value).fill(letter).join(' ')).join(' ');
  return { text, letters, total };
}

export const DETACHED_ERRORS = {
  empty: 'Aucune lettre arabe reconnue dans le texte.',
  tooLong: `Texte trop long : plus de ${MAX_DETACHED_LETTERS.toLocaleString('fr-FR')} lettres à écrire. Raccourcissez-le.`,
};
