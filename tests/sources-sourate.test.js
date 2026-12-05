import { describe, it, expect } from 'vitest';
import { createRequire } from 'module';
const require = createRequire(import.meta.url);
const { getSource, listFields } = require('../server/sources');

describe('Source « sourate » (Al Qalam)', () => {
  it('lit le nœud sourate et ne renvoie que le nom et le contenu', () => {
    const src = getSource('sourate');
    expect(src.ref()).toBe('sourate');
    expect(listFields(src, { sourate: 'الفاتحة', contenu: 'بسم الله', note: 'interne' })).toEqual({ sourate: 'الفاتحة', contenu: 'بسم الله' });
  });
});
