import { describe, it, expect, beforeEach, vi } from 'vitest';

const files = new Map();
let nativeOn = true;
let implemented = true;
const plugin = {
  async mediaRead({ folder, name, withData = true }) {
    if (!implemented) throw Object.assign(new Error('not implemented'), { code: 'UNIMPLEMENTED' });
    const data = files.get(folder + '/' + name);
    return data ? { exists: true, ...(withData ? { data } : {}) } : { exists: false };
  },
  async mediaWrite({ folder, name, data }) {
    if (!implemented) throw Object.assign(new Error('not implemented'), { code: 'UNIMPLEMENTED' });
    files.set(folder + '/' + name, data); return { path: name };
  },
  async mediaDelete({ folder, name }) { files.delete(folder + '/' + name); },
  async mediaOpen({ folder, name }) { if (!files.has(folder + '/' + name)) throw new Error('missing'); },
};
vi.mock('../nativeFiles', () => ({
  nativePlugin: async () => (nativeOn ? { plugin } : null),
  isUnimplemented: (e) => e?.code === 'UNIMPLEMENTED',
  toBase64: async (blob) => Buffer.from(await blob.arrayBuffer()).toString('base64'),
}));

const web = new Map();
vi.mock('./webMediaCache', () => ({
  readCached: async (id) => web.get(id) || null,
  saveCached: async (id, blob, meta) => { web.set(id, { blob, ...meta }); },
  deleteCached: async (id) => { web.delete(id); },
}));

const store = await import('./mediaStore');
const voice = { kind: 'audio', fmt: 'webm' };
const pdf = { kind: 'document', fmt: 'pdf', name: 'Livre.pdf' };
const photo = { kind: 'image', fmt: 'jpg' };

beforeEach(() => { files.clear(); web.clear(); nativeOn = true; implemented = true; store.__resetNative(); });

describe('noms et dossiers', () => {
  it('range comme WhatsApp', () => {
    expect(store.mediaFileName('-NQW-QC_Fo7rEAPR3YDC', voice)).toBe('AUD--NQW-QC_Fo7rEAPR3YDC.webm');
    expect(store.mediaFileName('m/1', photo)).toBe('IMG-m_1.jpg');
    expect(store.mediaFileName('m1', { kind: 'document', name: 'notes.DOCX' })).toBe('DOC-m1.docx');
    expect(store.FOLDERS).toEqual({ audio: 'Asrar Pro Audio', image: 'Asrar Pro Images', file: 'Asrar Pro Documents' });
    expect(store.mediaMime(pdf)).toBe('application/pdf');
  });
});

describe('application Android', () => {
  it('écrit dans le dossier du téléphone et relit le fichier', async () => {
    await store.saveMedia('m1', voice, new Blob(['son'], { type: 'audio/webm' }));
    expect([...files.keys()]).toEqual(['Asrar Pro Audio/AUD-m1.webm']);
    expect(web.size).toBe(0);
    const hit = await store.readMedia('m1', voice);
    expect(await hit.blob.text()).toBe('son');
    expect(hit.blob.type).toBe('audio/webm');
    expect(await store.hasMedia('m1', voice)).toBe(true);
  });

  it('ouvre un document rangé ; oublie un fichier', async () => {
    expect(await store.openMedia('d1', pdf)).toBe(false);
    await store.saveMedia('d1', pdf, new Blob(['%PDF']));
    expect(files.has('Asrar Pro Documents/DOC-d1.pdf')).toBe(true);
    expect(await store.openMedia('d1', pdf)).toBe(true);
    await store.forgetMedia('d1', pdf);
    expect(await store.readMedia('d1', pdf)).toBeNull();
  });
});

describe('navigateur ou ancien APK', () => {
  it('cache du navigateur sans application', async () => {
    nativeOn = false;
    await store.saveMedia('m2', photo, new Blob(['img']));
    expect(files.size).toBe(0);
    expect(await (await store.readMedia('m2', photo)).blob.text()).toBe('img');
    expect(await store.openMedia('m2', photo)).toBe(false);
  });

  it('APK sans les nouvelles méthodes : repli sur le cache', async () => {
    implemented = false;
    await store.saveMedia('m3', voice, new Blob(['v']), { duration: 2 });
    expect(web.get('m3').duration).toBe(2);
    expect((await store.readMedia('m3', voice)).duration).toBe(2);
  });
});
