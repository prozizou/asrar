import { describe, it, expect, beforeEach } from 'vitest';
import { readVoice, saveVoice, deleteVoice, VOICE_CACHE_MAX } from './voiceCache';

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

describe('voiceCache', () => {
  let fake;
  beforeEach(() => { fake = fakeCaches(); globalThis.caches = fake.api; });

  it('relit un vocal enregistré avec sa durée et sa forme d’onde', async () => {
    await saveVoice('m1', new Blob(['abc'], { type: 'audio/webm' }), { duration: 3.2, peaks: [0.1234, 1] });
    const hit = await readVoice('m1');
    expect(hit.duration).toBe(3.2);
    expect(hit.peaks).toEqual([0.123, 1]);
    expect(await hit.blob.text()).toBe('abc');
    expect(hit.blob.type).toBe('audio/webm');
  });

  it('null si absent, ou après suppression', async () => {
    expect(await readVoice('x')).toBeNull();
    await saveVoice('m2', new Blob(['z']));
    await deleteVoice('m2');
    expect(await readVoice('m2')).toBeNull();
  });

  it('borne le nombre de vocaux (les plus anciens sortent)', async () => {
    for (let i = 0; i < VOICE_CACHE_MAX + 3; i++) await saveVoice('v' + i, new Blob(['a']));
    expect(fake.store.size).toBe(VOICE_CACHE_MAX);
    expect(await readVoice('v0')).toBeNull();
    expect(await readVoice('v' + (VOICE_CACHE_MAX + 2))).not.toBeNull();
  });

  it('silencieux sans Cache Storage', async () => {
    delete globalThis.caches;
    await expect(saveVoice('a', new Blob(['a']))).resolves.toBeUndefined();
    expect(await readVoice('a')).toBeNull();
  });
});
