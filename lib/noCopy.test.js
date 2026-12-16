import { describe, expect, it, vi } from 'vitest';
import { installNoCopy, isEditableTarget } from './noCopy';

const el = (editable) => ({ closest: () => (editable ? {} : null) });

describe('Protection anti-copie', () => {
  it('bloque copie / sélection / menu contextuel hors des champs de saisie', () => {
    const handlers = {};
    const doc = { addEventListener: (k, f) => { handlers[k] = f; }, removeEventListener: vi.fn() };
    const remove = installNoCopy(doc);
    for (const name of ['copy', 'cut', 'selectstart', 'contextmenu']) {
      const text = { target: el(false), preventDefault: vi.fn() };
      handlers[name](text); expect(text.preventDefault).toHaveBeenCalled();
      const input = { target: el(true), preventDefault: vi.fn() };
      handlers[name](input); expect(input.preventDefault).not.toHaveBeenCalled();
    }
    remove(); expect(doc.removeEventListener).toHaveBeenCalledTimes(5);
  });
  it('reconnaît les cibles modifiables', () => {
    expect(isEditableTarget(null)).toBe(false);
    expect(isEditableTarget(el(true))).toBe(true);
  });
});
