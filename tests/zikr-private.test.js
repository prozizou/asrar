// Zikr PRIVÉ = personnel : aucune validation admin, aucun lien de partage,
// aucun autre participant. Zikr PUBLIC : validation admin requise.
import { describe, it, expect } from 'vitest';
import { database, runtime, invoke } from './support/runtime';

const base = { target: 100, total: 0, membersCount: 1, presetId: 'soubhanallah', arabic: 'سبحان الله', transliteration: 'SoubhânAllah' };
const load = (db, user) => runtime(db, user ? { user } : {})('pages/api/zikr.js').default;

describe('Zikr privé / public', () => {
  it('privé : visible et utilisable tout de suite par le créateur, sans validation', async () => {
    const db = database({});
    const h = load(db);
    const created = await invoke(h, { action: 'create', name: 'Mon zikr', presetId: 'soubhanallah', target: 100, private: true });
    expect(created.code).toBe(200);
    const list = (await invoke(h, { action: 'list' })).body.groups;
    expect(list[0]).toMatchObject({ id: created.body.id, private: true, approved: true, status: 'owner' });
    expect((await invoke(h, { action: 'get', groupId: created.body.id })).body).toMatchObject({ private: true, approved: true });
  });

  it('public : en attente de validation de l’administrateur', async () => {
    const db = database({});
    const h = load(db);
    const created = await invoke(h, { action: 'create', name: 'Zikr ouvert', presetId: 'soubhanallah', target: 100, private: false });
    expect((await invoke(h, { action: 'list' })).body.groups[0]).toMatchObject({ id: created.body.id, approved: false });
  });

  it('privé : introuvable et impossible à rejoindre pour un autre compte', async () => {
    const db = database({ zikr_groups: { g: { ...base, name: 'Perso', private: true, approved: false, ownerUid: 'owner' } },
      zikr_members: { g: { owner: { fait: 0 } } } });
    const other = load(db, { uid: 'other', email: 'other@example.invalid' });
    expect((await invoke(other, { action: 'list' })).body.groups).toEqual([]);
    expect((await invoke(other, { action: 'get', groupId: 'g' })).code).toBe(404);
    const join = await invoke(other, { action: 'join', groupId: 'g', phone: '+221771234567' });
    expect(join.code).toBe(403);
    expect(db.read('zikr_requests')).toBeNull();
  });

  it('privé → public : la validation de l’administrateur redevient nécessaire', async () => {
    const db = database({ zikr_groups: { g: { ...base, name: 'Perso', private: true, ownerUid: 'tester' } },
      zikr_members: { g: { tester: { fait: 0 } } } });
    const h = load(db);
    const r = await invoke(h, { action: 'update', groupId: 'g', name: 'Perso', presetId: 'soubhanallah', target: 100, private: false });
    expect(r.code).toBe(200);
    expect(db.read('zikr_groups/g/approved')).toBe(false);
    const other = load(db, { uid: 'other', email: 'other@example.invalid' });
    expect((await invoke(other, { action: 'list' })).body.groups).toEqual([]);
  });
});
