// Systèmes de valeurs personnels du module Abajad (app/abajad/page.tsx) :
// chacun donne SA valeur à chaque lettre, y compris aux formes que les deux
// systèmes intégrés ramènent à une autre lettre (ة, ى, ء, ؤ, ئ). Gardés sur
// l'appareil (localStorage), comme l'historique de la Géomancie.
import { ABAJAD_TABLES } from './abjad';

const STORAGE_KEY = 'asrar_abajad_systems';
export const MAX_SYSTEMS = 20;
export const MAX_NAME_LENGTH = 40;
export const MAX_LETTER_VALUE = 1_000_000_000;

// Les 28 lettres dans l'ordre alphabétique arabe (celui des tables de
// valeurs), puis les formes propres aux systèmes personnels.
export const SYSTEM_LETTERS = [
  'ا', 'ب', 'ت', 'ث', 'ج', 'ح', 'خ', 'د', 'ذ', 'ر', 'ز', 'س', 'ش', 'ص',
  'ض', 'ط', 'ظ', 'ع', 'غ', 'ف', 'ق', 'ك', 'ل', 'م', 'ن', 'ه', 'و', 'ي',
  'ة', 'ى', 'ء', 'ؤ', 'ئ',
];

// Valeurs de départ d'un nouveau système, copiées d'un système intégré : les
// formes ة, ى, ؤ, ئ reprennent la lettre à laquelle ce système les ramène
// (ه, ي, و, ي) et ء vaut 1 comme dans les tables — un système copié donne
// donc les mêmes totaux.
export function valuesFrom(base) {
  const table = Object.fromEntries(ABAJAD_TABLES[base === 'mashriqi' ? 'mashriqi' : 'maghrebi']);
  return {
    ...table,
    'ة': table['ه'], 'ى': table['ي'], 'ء': table['ء'], 'ؤ': table['و'], 'ئ': table['ي'],
  };
}

// Normalisation propre aux systèmes personnels : ة, ى, ء, ؤ, ئ gardent leur
// identité ; seules les variantes de l'alif (أ إ آ ٱ) deviennent ا, et les
// formes persanes ی/ک deviennent ي/ك.
export function normalizeForSystem(str) {
  return String(str || '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ی/g, 'ي')
    .replace(/ک/g, 'ك')
    .replace(/[^ء-ي]/g, '');
}

export function systemTotal(input, values) {
  let total = 0;
  for (const ch of normalizeForSystem(input)) total += Number(values?.[ch]) || 0;
  return total;
}

function cleanValue(v) {
  const n = Math.trunc(Number(v));
  return Number.isFinite(n) && n >= 0 ? Math.min(n, MAX_LETTER_VALUE) : 0;
}

// Valide et normalise un système (lecture du stockage comme enregistrement) :
// null si le nom manque. Toute lettre absente ou invalide vaut 0.
export function sanitizeSystem(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const name = String(raw.name || '').trim().slice(0, MAX_NAME_LENGTH);
  if (!name) return null;
  const id = typeof raw.id === 'string' && raw.id ? raw.id.slice(0, 40) : newSystemId();
  const values = {};
  for (const letter of SYSTEM_LETTERS) values[letter] = cleanValue(raw.values?.[letter]);
  return { id, name, values };
}

export function newSystemId() {
  return 'sys_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
}

export function loadSystems() {
  try {
    const list = JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]');
    if (!Array.isArray(list)) return [];
    return list.map(sanitizeSystem).filter(Boolean).slice(0, MAX_SYSTEMS);
  } catch {
    return [];
  }
}

function persist(list) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(list));
  } catch {}
  return list;
}

// Ajoute ou remplace (même id) un système ; renvoie la liste à jour.
export function saveSystem(system) {
  const clean = sanitizeSystem(system);
  const list = loadSystems();
  if (!clean) return list;
  const index = list.findIndex((s) => s.id === clean.id);
  if (index >= 0) list[index] = clean;
  else if (list.length < MAX_SYSTEMS) list.push(clean);
  return persist(list);
}

export function deleteSystem(id) {
  return persist(loadSystems().filter((s) => s.id !== id));
}
