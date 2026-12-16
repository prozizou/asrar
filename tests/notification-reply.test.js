// Réponse directe depuis une notification Android : jeton signé
// (server/notificationReply.js), API pages/api/notification-reply.js et
// message FCM « data » réservé aux APK capables (server/notificationTransport.js).
import { afterEach, describe, expect, it, vi } from 'vitest';
import { database, runtime, invoke } from './support/runtime';

vi.setConfig({ testTimeout: 30000 });
afterEach(() => vi.unstubAllEnvs());

const env = { NOTIF_REPLY_SECRET: 'secret-test' };
const tokens = runtime(database({}))('server/notificationReply.js');

describe('Jeton de réponse', () => {
  const now = 1_800_000_000_000;
  it('authentique : compte et discussion du jeton seulement', () => {
    const token = tokens.signReplyToken('buyer1', { k: 'ac', t: 'dm_buyer1_seller1' }, now, env);
    expect(tokens.verifyReplyToken(token, now + 1000, env)).toEqual({ uid: 'buyer1', k: 'ac', t: 'dm_buyer1_seller1' });
  });
  it('refusé si expiré, modifié, signé ailleurs ou sans secret', () => {
    const token = tokens.signReplyToken('buyer1', { k: 'zikr', t: 'g1' }, now, env);
    expect(tokens.verifyReplyToken(token, now + tokens.REPLY_TTL_MS + 1, env)).toBeNull();
    const [body, sig] = token.split('.');
    const forged = Buffer.from(JSON.stringify({ ...JSON.parse(Buffer.from(body, 'base64url')), u: 'admin1' })).toString('base64url');
    expect(tokens.verifyReplyToken(forged + '.' + sig, now, env)).toBeNull();
    expect(tokens.verifyReplyToken(token, now, { NOTIF_REPLY_SECRET: 'autre' })).toBeNull();
    expect(tokens.verifyReplyToken('x', now, env)).toBeNull();
    expect(tokens.signReplyToken('buyer1', { k: 'ac', t: 'c' }, now, {})).toBe('');
  });
  it('cible lue dans meta.reply, valeurs sûres seulement', () => {
    expect(tokens.replyTarget({ reply: { k: 'ac', t: 'c1' } })).toEqual({ k: 'ac', t: 'c1' });
    expect(tokens.replyTarget({ reply: { k: 'mail', t: 'c1' } })).toBeNull();
    expect(tokens.replyTarget({ reply: { k: 'ac', t: '../x' } })).toBeNull();
    expect(tokens.replyTarget({ tagSuffix: 'c1' })).toBeNull();
  });
});

const U = {
  seller: { uid: 'seller1', email: 'seller@example.test', name: 'Vendeur' },
  buyer: { uid: 'buyer1', email: 'buyer@example.test', name: 'Acheteur' },
  other: { uid: 'other1', email: 'other@example.test', name: 'Autre' },
};
const accounts = Object.fromEntries(Object.values(U).map((u) => [u.uid,
  { uid: u.uid, email: u.email, emailVerified: true, displayName: u.name, disabled: u.uid === 'other1' && false }]));

function chat(db, user) {
  return runtime(db, { user, stubs: { 'server/access.js': { verifyUser: async () => ({ ...user, email_verified: true }), isAdmin: async () => false } } })('pages/api/asrar-chat.js').default;
}
function replyApi(db, overrides = {}) {
  return runtime(db, { stubs: {
    'server/access.js': { verifyUser: async () => { throw new Error('jeton Firebase inattendu'); }, isAdmin: async () => false },
    'server/grant.js': { app: () => ({ database: () => db, messaging: () => ({ send: async () => {} }),
      auth: () => ({ getUser: async (uid) => ({ ...accounts[uid], ...overrides[uid] }) }) }) },
  } })('pages/api/notification-reply.js').default;
}
const ok = async (h, action, body) => {
  const r = await invoke(h, { action, ...body });
  if (r.code !== 200) throw new Error(`${action} → ${r.code} ${JSON.stringify(r.body)}`);
  return r.body;
};

describe('API notification-reply', () => {
  async function setup() {
    vi.stubEnv('NOTIF_REPLY_SECRET', 'secret-test');
    const db = database({});
    for (const [handle, u] of [['vendeur', U.seller], ['acheteur', U.buyer], ['autre', U.other]]) {
      await ok(chat(db, u), 'profile.save', { handle, displayName: u.name, bio: '' });
    }
    const cid = (await ok(chat(db, U.buyer), 'conv.dm', { handle: 'vendeur' })).id;
    return { db, cid };
  }

  it('publie la réponse au nom du compte du jeton, comme dans l’application', async () => {
    const { db, cid } = await setup();
    const token = tokens.signReplyToken(U.seller.uid, { k: 'ac', t: cid });
    const r = await invoke(replyApi(db), { token, text: '  Bonsoir, oui disponible  ' });
    expect(r.code).toBe(200);
    expect(r.body).toEqual({ ok: true });
    const seen = await ok(chat(db, U.buyer), 'msg.list', { cid });
    expect(seen.messages.at(-1)).toMatchObject({ text: 'Bonsoir, oui disponible', uid: U.seller.uid });
  });

  it('refuse un non-membre, un jeton invalide, un texte vide et un compte désactivé', async () => {
    const { db, cid } = await setup();
    const intrus = tokens.signReplyToken(U.other.uid, { k: 'ac', t: cid });
    expect((await invoke(replyApi(db), { token: intrus, text: 'intrus' })).code).toBe(403);
    expect((await invoke(replyApi(db), { token: 'faux.jeton', text: 'x' })).code).toBe(401);
    const token = tokens.signReplyToken(U.seller.uid, { k: 'ac', t: cid });
    expect((await invoke(replyApi(db), { token, text: '   ' })).code).toBe(400);
    expect((await invoke(replyApi(db, { seller1: { disabled: true } }), { token, text: 'x' })).code).toBe(403);
    expect((await ok(chat(db, U.buyer), 'msg.list', { cid })).messages).toHaveLength(0);
  });
});

describe('Transport FCM', () => {
  const notification = { type: 'asrar_chat', title: 'Nouveau message de Boubakry', body: 'Bonsoir', targetUrl: '/asrar-chat?c=c1',
    meta: { tagSuffix: 'c1', reply: { k: 'ac', t: 'c1' } }, createdAt: Date.now() };
  function fixture(device) {
    vi.stubEnv('FIREBASE_TEST_MODE', 'false');
    vi.stubEnv('NOTIF_REPLY_SECRET', 'secret-test');
    const sent = [];
    const db = database({ notification_jobs: { j: { kind: 'delivery', uid: 'tester', notificationId: 'n', notification,
      status: 'queued', availableAt: 0, createdAt: Date.now(), attempts: 0 } },
      fcm_devices: { tester: { android: { token: 'android', updatedAt: 1, ...device } } } });
    const worker = runtime(db, { stubs: {
      'server/webPush.js': { sendWebPush: async () => {} },
      'server/grant.js': { app: () => ({ messaging: () => ({ send: async (m) => { sent.push(m); } }) }) },
    } })('server/notificationWorker.js');
    return { db, sent, worker };
  }

  it('APK capable : message « data » avec jeton de réponse', async () => {
    const { db, sent, worker } = fixture({ inlineReply: true });
    await worker.processNotificationQueue(db);
    expect(sent).toHaveLength(1);
    expect(sent[0].notification).toBeUndefined();
    expect(sent[0].android.priority).toBe('high');
    expect(sent[0].data).toMatchObject({ title: notification.title, body: 'Bonsoir', url: '/asrar-chat?c=c1' });
    expect(tokens.verifyReplyToken(sent[0].data.replyToken)).toEqual({ uid: 'tester', k: 'ac', t: 'c1' });
  });

  it('ancien APK : notification classique inchangée', async () => {
    const { db, sent, worker } = fixture({});
    await worker.processNotificationQueue(db);
    expect(sent[0].notification.title).toBe(notification.title);
    expect(sent[0].android.notification.tag).toBeTruthy();
    expect(sent[0].data?.replyToken).toBeUndefined();
  });
});
