import { describe, it, expect, beforeEach, vi } from 'vitest';
import {
  SYSTEM_LETTERS, valuesFrom, normalizeForSystem, systemTotal, sanitizeSystem,
  loadSystems, saveSystem, deleteSystem, MAX_SYSTEMS,
} from './abajadSystems';
import { abajadTextStats } from './abjad';

function memoryStorage() {
  const data = new Map();
  return {
    getItem: (k) => (data.has(k) ? data.get(k) : null),
    setItem: (k, v) => data.set(k, String(v)),
    removeItem: (k) => data.delete(k),
  };
}

describe('systèmes de valeurs personnels — calcul', () => {
  it('33 lettres : les 28 lettres et ة ى ء ؤ ئ', () => {
    expect(SYSTEM_LETTERS).toHaveLength(33);
    expect(new Set(SYSTEM_LETTERS).size).toBe(33);
  });

  it('un système copié d’un système intégré donne les mêmes totaux', () => {
    const text = 'بِسْمِ ٱللَّهِ ٱلرَّحْمَـٰنِ ٱلرَّحِيمِ رحمة مسئول مؤمن على';
    const stats = abajadTextStats(text);
    expect(systemTotal(text, valuesFrom('mashriqi'))).toBe(stats.mash);
    expect(systemTotal(text, valuesFrom('maghrebi'))).toBe(stats.magh);
  });

  it('ة, ى, ء, ؤ, ئ gardent leur propre valeur', () => {
    expect(normalizeForSystem('رحمة على سماء مؤمن سائل أحمد')).toBe('رحمةعلىسماءمؤمنسائلاحمد');
    const values = { ...valuesFrom('maghrebi'), 'ة': 400, 'ء': 1, 'ؤ': 1, 'ئ': 1, 'ى': 10 };
    expect(systemTotal('ة', values)).toBe(400);
    expect(systemTotal('ءؤئ', values)).toBe(3);
  });
});

describe('systèmes de valeurs personnels — stockage', () => {
  beforeEach(() => {
    vi.stubGlobal('localStorage', memoryStorage());
  });

  it('sanitizeSystem : nom requis, valeurs entières ≥ 0, lettres manquantes à 0', () => {
    expect(sanitizeSystem({ name: '  ' })).toBeNull();
    const s = sanitizeSystem({ id: 'a', name: ' Mon système ', values: { 'ا': '7', 'ب': -3, 'ج': 2.9 } });
    expect(s.name).toBe('Mon système');
    expect(s.values['ا']).toBe(7);
    expect(s.values['ب']).toBe(0);
    expect(s.values['ج']).toBe(2);
    expect(s.values['ئ']).toBe(0);
  });

  it('enregistre, remplace (même id), supprime', () => {
    saveSystem({ id: 'a', name: 'A', values: valuesFrom('maghrebi') });
    saveSystem({ id: 'b', name: 'B', values: {} });
    saveSystem({ id: 'a', name: 'A2', values: {} });
    expect(loadSystems().map((s) => s.name)).toEqual(['A2', 'B']);
    expect(deleteSystem('a').map((s) => s.id)).toEqual(['b']);
    expect(loadSystems()).toHaveLength(1);
  });

  it(`au plus ${MAX_SYSTEMS} systèmes ; stockage illisible → liste vide`, () => {
    for (let i = 0; i < MAX_SYSTEMS + 3; i++) saveSystem({ id: 'id' + i, name: 'S' + i });
    expect(loadSystems()).toHaveLength(MAX_SYSTEMS);
    localStorage.setItem('asrar_abajad_systems', '{oops');
    expect(loadSystems()).toEqual([]);
  });
});
