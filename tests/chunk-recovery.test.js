import { describe, expect, it, vi } from 'vitest';
import { isChunkError, isAppScript, reloadOnce } from '../lib/chunkRecovery';

function memoryStorage() {
  const data = new Map();
  return { getItem: (k) => (data.has(k) ? data.get(k) : null), setItem: (k, v) => data.set(k, v) };
}

describe('Fichier JS disparu après un déploiement', () => {
  it('reconnaît les erreurs de chargement de morceaux et les scripts du build', () => {
    expect(isChunkError({ name: 'ChunkLoadError', message: 'x' })).toBe(true);
    expect(isChunkError(new Error('Loading chunk 4968 failed.'))).toBe(true);
    expect(isChunkError(new TypeError('Failed to fetch dynamically imported module: /x.js'))).toBe(true);
    expect(isChunkError(new Error('autre'))).toBe(false);
    expect(isAppScript({ tagName: 'SCRIPT', src: 'https://www.asrarpro.com/_next/static/chunks/4968.js' })).toBe(true);
    expect(isAppScript({ tagName: 'SCRIPT', src: 'https://pagead2.googlesyndication.com/x.js' })).toBe(false);
  });
  it('recharge une seule fois par minute, jamais en boucle', () => {
    const storage = memoryStorage(), reload = vi.fn();
    expect(reloadOnce(1_000_000, storage, reload)).toBe(true);
    expect(reloadOnce(1_030_000, storage, reload)).toBe(false);
    expect(reloadOnce(1_061_000, storage, reload)).toBe(true);
    expect(reload).toHaveBeenCalledTimes(2);
  });
  it('sans stockage disponible, ne recharge pas', () => {
    const reload = vi.fn();
    expect(reloadOnce(1, { getItem: () => { throw new Error('bloqué'); }, setItem: () => {} }, reload)).toBe(false);
    expect(reload).not.toHaveBeenCalled();
  });
});
