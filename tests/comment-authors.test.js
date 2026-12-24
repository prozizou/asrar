import { describe, expect, it } from 'vitest';
import { database, runtime, invoke } from './support/runtime';

// Profils Firebase Auth simulés (nom de profil et photo).
const profiles = {
  alice: { uid: 'alice', displayName: 'Alice Diop', photoURL: 'https://lh3.googleusercontent.com/a' },
  bob: { uid: 'bob', displayName: '', photoURL: '' },
  mail: { uid: 'mail', displayName: 'mail@example.test', photoURL: '' },
};
const grant = (db) => ({ app: () => ({ database: () => db, messaging: () => ({ send: async () => {} }),
  auth: () => ({ getUsers: async (ids) => ({ users: ids.map(({ uid }) => profiles[uid]).filter(Boolean) }) }) }) });
const load = (db, user) => runtime(db, { user, stubs: { 'server/grant.js': grant(db) } });
const leaks = (value) => /@|"uid"|"email"/.test(JSON.stringify(value));

describe('Commentaires : identité publique sans e-mail', () => {
  const db0 = () => database({
    comments: { protection: { s1: {
      c1: { uid: 'alice', email: 'alice@example.test', text: 'Premier', timestamp: 1 },
      c2: { uid: 'bob', email: 'bob@example.test', pseudo: 'bob@example.test', text: 'Ligne 1\nLigne 2', timestamp: 2 },
      c3: { uid: 'mail', email: 'mail@example.test', text: 'Avis', timestamp: 3, stars: 4 },
    } }, product: { p1: { c1: { uid: 'alice', email: 'alice@example.test', text: 'x', stars: 5 } } },
    vendor: { v1: { c1: { uid: 'bob', email: 'bob@example.test', text: 'y', stars: 3 } } },
    formation: { f1: { c1: { uid: 'bob', email: 'bob@example.test', text: 'z', stars: 2 } } } },
  });

  it('liste d’un secret : nom de profil, sinon « Membre », jamais d’e-mail ni d’uid', async () => {
    const db = db0();
    const handler = load(db, { uid: 'carol', email: 'carol@example.test', name: 'Carol' })('pages/api/social.js').default;
    const res = await invoke(handler, { action: 'get', cat: 'protection', key: 's1' });
    expect(res.body.comments.map((c) => c.name)).toEqual(['Alice Diop', 'Membre', 'Membre']);
    expect(res.body.comments[0]).toMatchObject({ id: 'c1', photo: 'https://lh3.googleusercontent.com/a', text: 'Premier', at: 1 });
    expect(res.body.comments[1].text).toBe('Ligne 1\nLigne 2');
    expect(res.body.comments[2].stars).toBe(4);
    expect(leaks(res.body)).toBe(false);
  });

  it('nouveau commentaire : nom du profil renvoyé, e-mail seulement stocké pour la modération', async () => {
    const db = db0();
    const handler = load(db, { uid: 'carol', email: 'carol@example.test', name: 'Carol Ndiaye', picture: 'https://lh3.googleusercontent.com/c' })('pages/api/social.js').default;
    const res = await invoke(handler, { action: 'comment', cat: 'protection', key: 's1', text: 'Merci' });
    expect(res.body.comment).toMatchObject({ name: 'Carol Ndiaye', photo: 'https://lh3.googleusercontent.com/c', text: 'Merci' });
    expect(leaks(res.body)).toBe(false);
    const stored = Object.values(db.read('comments/protection/s1')).find((c) => c.text === 'Merci');
    expect(stored).toMatchObject({ uid: 'carol', email: 'carol@example.test', name: 'Carol Ndiaye', nameSource: 'profile' });
  });

  it('lectures groupées (Marché, boutiques, formations) : nombres et étoiles seulement', async () => {
    const db = db0();
    const handler = load(db, { uid: 'carol', email: 'carol@example.test' })('pages/api/social.js').default;
    const market = await invoke(handler, { action: 'market-popularity' });
    expect(market.body.comments).toEqual({ p1: { c1: { stars: 5 } } });
    const vendors = await invoke(handler, { action: 'vendor-likes' });
    expect(vendors.body.vendorComments).toEqual({ v1: { c1: { stars: 3 } } });
    const formations = await invoke(handler, { action: 'formation-popularity' });
    expect(formations.body.comments).toEqual({ f1: { c1: { stars: 2 } } });
    for (const r of [market, vendors, formations]) expect(/@|email|"text"/.test(JSON.stringify(r.body.comments || r.body.vendorComments))).toBe(false);
  });

  it('bibliothèque : ancien nom tiré de l’e-mail remplacé par le profil, ordre chronologique', async () => {
    const db = database({ book_comments: { b1: {
      k2: { uid: 'bob', name: 'bob.secret', text: 'Deuxième', at: 20 },
      k1: { uid: 'alice', name: 'alice', text: 'Premier', at: 10 },
    } } });
    const handler = load(db, { uid: 'carol', email: 'carol@example.test', name: 'Carol' })('pages/api/book-social.js').default;
    const res = await invoke(handler, { action: 'list', bookKey: 'b1' });
    expect(res.body.comments.map((c) => [c.name, c.text])).toEqual([['Alice Diop', 'Premier'], ['Membre', 'Deuxième']]);
    expect(leaks(res.body)).toBe(false);
    const sent = await invoke(handler, { action: 'comment', bookKey: 'b1', text: 'Salam' });
    expect(sent.body.comment).toMatchObject({ name: 'Carol', text: 'Salam' });
    expect(leaks(sent.body)).toBe(false);
  });
  it('secrets : j’aime sur un commentaire (bascule) et réponse citée, sans uid', async () => {
    const db = db0();
    const handler = load(db, { uid: 'carol', email: 'carol@example.test', name: 'Carol' })('pages/api/social.js').default;
    const on = await invoke(handler, { action: 'comment-like', cat: 'protection', key: 's1', commentId: 'c1' });
    expect(on.body).toEqual({ likes: 1, liked: true });
    const reply = await invoke(handler, { action: 'comment', cat: 'protection', key: 's1', text: 'Je confirme', replyTo: 'c1' });
    expect(reply.body.comment.replyTo).toEqual({ id: 'c1', name: 'Alice Diop', text: 'Premier' });
    const list = await invoke(handler, { action: 'get', cat: 'protection', key: 's1' });
    expect(list.body.comments[0]).toMatchObject({ id: 'c1', likes: 1, liked: true });
    expect(list.body.comments.at(-1)).toMatchObject({ text: 'Je confirme', likes: 0, liked: false, replyTo: { id: 'c1', name: 'Alice Diop' } });
    expect(leaks(list.body)).toBe(false);
    const off = await invoke(handler, { action: 'comment-like', cat: 'protection', key: 's1', commentId: 'c1' });
    expect(off.body).toEqual({ likes: 0, liked: false });
    expect((await invoke(handler, { action: 'comment-like', cat: 'protection', key: 's1', commentId: 'absent' })).code).toBe(404);
    expect((await invoke(handler, { action: 'comment', cat: 'protection', key: 's1', text: 'x', replyTo: 'absent' })).code).toBe(404);
    expect((await invoke(handler, { action: 'comment-like', cat: 'protection', key: 's1', commentId: '../x' })).code).toBe(400);
  });

  it('bibliothèque : j’aime et réponse sur un commentaire', async () => {
    const db = database({ book_comments: { b1: { k1: { uid: 'alice', text: 'Premier', at: 10 } } } });
    const handler = load(db, { uid: 'carol', email: 'carol@example.test', name: 'Carol' })('pages/api/book-social.js').default;
    expect((await invoke(handler, { action: 'comment-like', bookKey: 'b1', commentId: 'k1' })).body).toEqual({ likes: 1, liked: true });
    const sent = await invoke(handler, { action: 'comment', bookKey: 'b1', text: 'Merci', replyTo: 'k1' });
    expect(sent.body.comment.replyTo).toEqual({ id: 'k1', name: 'Alice Diop', text: 'Premier' });
    const list = await invoke(handler, { action: 'list', bookKey: 'b1' });
    expect(list.body.comments.map((c) => [c.text, c.likes, c.liked, c.replyTo?.id])).toEqual([['Premier', 1, true, undefined], ['Merci', 0, false, 'k1']]);
    expect(leaks(list.body)).toBe(false);
  });
});
