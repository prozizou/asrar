import { describe, it, expect, beforeEach } from 'vitest';
import { readCached, saveCached, deleteCached, MEDIA_CACHE_MAX } from './webMediaCache';

// Cache Storage minimal (ordre d'insertion, remplacement = réinsertion en fin).
function fakeCaches() {
  const store = new Map();
  const cache = {
    async match(k) { const r = store.get(k); return r ? r.clone() : undefined; },
    async put(k, r) { store.delete(k); store.set(k, r); },
    async keys() { return [...store.keys()]; },
    async delete(k) { return store.delete(k); },
  };
  return { store, api: { open: async () => cache } };
}

describe('webMediaCache', () => {
  let fake;
  beforeEach(() => { fake = fakeCaches(); globalThis.caches = fake.api; });

  it('relit un vocal enregistré avec sa durée et sa forme d’onde', async () => {
    await saveCached('m1', new Blob(['abc'], { type: 'audio/webm' }), { duration: 3.2, peaks: [0.1234, 1] });
    const hit = await readCached('m1');
    expect(hit.duration).toBe(3.2);
    expect(hit.peaks).toEqual([0.123, 1]);
    expect(await hit.blob.text()).toBe('abc');
    expect(hit.blob.type).toBe('audio/webm');
  });

  it('null si absent, ou après suppression', async () => {
    expect(await readCached('x')).toBeNull();
    await saveCached('m2', new Blob(['z']));
    await deleteCached('m2');
    expect(await readCached('m2')).toBeNull();
  });

  it('borne le nombre de vocaux (les plus anciens sortent)', async () => {
    for (let i = 0; i < MEDIA_CACHE_MAX + 3; i++) await saveCached('v' + i, new Blob(['a']));
    expect(fake.store.size).toBe(MEDIA_CACHE_MAX);
    expect(await readCached('v0')).toBeNull();
    expect(await readCached('v' + (MEDIA_CACHE_MAX + 2))).not.toBeNull();
  });

  it('silencieux sans Cache Storage', async () => {
    delete globalThis.caches;
    await expect(saveCached('a', new Blob(['a']))).resolves.toBeUndefined();
    expect(await readCached('a')).toBeNull();
  });
});
