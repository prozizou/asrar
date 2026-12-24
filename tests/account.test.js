import { describe, expect, it } from 'vitest';
import { database, runtime, invoke } from './support/runtime';
const user = { uid: 'tester', email: 'user@example.test' };
const revocationChecks = [];
function setup(initial = {}, { recent = true, admin = false, status = null } = {}) {
  const db = database(initial), load = runtime(db, { user, stubs: {
    'server/grant.js': { app: () => ({ database: () => db, auth: () => ({
      verifyIdToken: async (_token, checkRevoked) => { if (checkRevoked) revocationChecks.push(true); return { auth_time: Date.now() / 1000 - (recent ? 0 : 10000) }; },
      getUser: async () => ({ displayName: 'Utilisateur', emailVerified: true, metadata: { creationTime: '2026-01-01' } }),
      updateUser: async () => {},
    }) }) },
    'server/access.js': { verifyUser: async () => user, emailKey: (email) => email.replace(/\./g, ','), isAdmin: async () => admin,
      getAccessStatus: async () => status || ({ allowed: true, admin, vip: false, level: 15000, expiresAt: Date.now() + 86400000, purchase: { token: 'must-stay-private' } }) },
  } });
  return { db, load, handler: load('pages/api/account.js').default };
}
describe('Compte et données personnelles', () => {
  it('app gratuite : affiche le vrai abonnement, pas l’accès ouvert à tous', async () => {
    const { handler } = setup({}, { status: { allowed: true, adFree: false, subscriptionLevel: 0, admin: false, vip: false, level: Infinity, expiresAt: null } });
    const result = await invoke(handler);
    expect(result.body.subscription).toMatchObject({ allowed: false, level: 0 });
  });
  it('affiche le palier et la date sans livrer les jetons d’achat ou d’appareil', async () => {
    const { handler } = setup({ fcm_devices: { tester: { device: { token: 'private-device' } } } });
    const result = await invoke(handler);
    expect(result.code).toBe(200);
    expect(result.body.subscription).toMatchObject({ level: 15000, allowed: true });
    expect(JSON.stringify(result.body)).not.toContain('must-stay-private');
    expect(JSON.stringify(result.body)).not.toContain('private-device');
    expect(result.headers['Cache-Control']).toBe('no-store');
  });
  it('lectures (contact-get, summary) : pas d’aller-retour de révocation vers Firebase Auth', async () => {
    const { handler } = setup();
    revocationChecks.length = 0;
    expect((await invoke(handler, { action: 'contact-get' })).code).toBe(200);
    expect((await invoke(handler)).code).toBe(200);
    expect(revocationChecks).toHaveLength(0);
    await invoke(handler, { action: 'export' });
    expect(revocationChecks).toHaveLength(1);
  });
  it('exige une connexion récente pour l’export et la demande de suppression', async () => {
    const { db, handler } = setup({}, { recent: false });
    for (const body of [{ action: 'export' }, { action: 'request-privacy', kind: 'delete' }]) {
      const result = await invoke(handler, body);
      expect(result.code).toBe(401); expect(result.body.code).toBe('RECENT_LOGIN_REQUIRED');
    }
    expect(db.read('privacy_requests')).toBeNull();
  });
  it('ne crée qu’une demande de données en cours et la réserve à son propriétaire', async () => {
    const { db, handler } = setup();
    const result = await Promise.all([invoke(handler, { action: 'request-privacy', kind: 'delete', uid: 'other' }), invoke(handler, { action: 'request-privacy', kind: 'delete' })]);
    expect(result.every((r) => r.code === 200)).toBe(true);
    expect(Object.keys(db.read('privacy_requests'))).toEqual(['tester']);
    expect(db.read('privacy_requests/tester/status')).toBe('pending');
    expect(db.read('user_sessions/tester')).toBeNull();
  });
  it('le refus des notifications retire les appareils et empêche leur réinscription automatique', async () => {
    const { db, handler, load } = setup({ fcm_devices: { tester: { device: { token: 'old' } } }, push_subscriptions: { tester: { web: {} } } });
    expect((await invoke(handler, { action: 'settings', analytics: false, pushEnabled: false })).code).toBe(200);
    expect(db.read('fcm_devices/tester')).toBeNull(); expect(db.read('push_subscriptions/tester')).toBeNull();
    expect((await invoke(load('pages/api/push-fcm-register.js').default, { action: 'register', platform: 'android', token: 'valid-length-local-token' })).code).toBe(409);
  });
  it('un téléphone n’appartient qu’au dernier compte qui s’y est inscrit', async () => {
    const { deviceIdFromToken } = await import('../lib/pushDevices');
    const id = deviceIdFromToken('shared-phone-token');
    const { db, load } = setup({ fcm_devices: { previous: { [id]: { token: 'shared-phone-token' } } },
      push_device_owner: { ['fcm_' + id]: 'previous' } });
    const register = load('pages/api/push-fcm-register.js').default;
    expect((await invoke(register, { action: 'register', platform: 'android', token: 'shared-phone-token' })).code).toBe(200);
    expect(db.read('fcm_devices/previous/' + id)).toBeNull();
    expect(db.read('fcm_devices/tester/' + id + '/token')).toBe('shared-phone-token');
    expect(db.read('push_device_owner/fcm_' + id)).toBe('tester');
    expect((await invoke(register, { action: 'unregister', token: 'shared-phone-token' })).code).toBe(200);
    expect(db.read('push_device_owner/fcm_' + id)).toBeNull();
  });
  it('conserve les notifications dans l’application même après refus des push', async () => {
    const { db, load } = setup({ account_settings: { tester: { pushEnabled: false } },
      fcm_devices: { tester: { d: { token: 'must-not-send' } } } });
    await load('server/notificationQueue.js').enqueueNotification(db, { type: 'users', uids: ['tester'] },
      { type: 'document', title: 'Notification', body: 'Dans l’application', targetUrl: '/notifications' }, 'private-push-test');
    await load('server/notificationWorker.js').processNotificationQueue(db);
    expect(Object.keys(db.read('notifications/tester'))).toHaveLength(1);
    expect(Object.values(db.read('notification_jobs')).every((job) => job.status === 'completed')).toBe(true);
  });
  it('enregistre l’activité de chaque utilisateur connecté, sans réglage préalable', async () => {
    const { db, load } = setup();
    expect((await invoke(load('pages/api/track.js').default, { type: 'product_view', productKey: 'p' })).code).toBe(200);
    expect(Object.values(db.read('activity_feed'))[0]).toMatchObject({ uid: 'tester', type: 'product_view' });
    expect(Object.keys(db.read('views/product/p'))).toEqual(['tester']);
    expect(db.read('user_sessions/tester/uid')).toBe('tester');
  });
  it('interdit le traitement des demandes de données à un utilisateur ordinaire', async () => {
    const { db, handler } = setup({ privacy_requests: { other: { status: 'pending' } } });
    expect((await invoke(handler, { action: 'privacy-list' })).code).toBe(403);
    expect((await invoke(handler, { action: 'privacy-update', uid: 'other', status: 'completed', note: 'Falsifiée' })).code).toBe(403);
    expect(db.read('privacy_requests/other/status')).toBe('pending');
  });
  it('journalise une réponse administrateur et ne confond pas réponse et effacement automatique', async () => {
    const { db, handler } = setup({ privacy_requests: { other: { uid: 'other', status: 'pending', kind: 'delete' } } }, { admin: true });
    expect((await invoke(handler, { action: 'privacy-update', uid: 'other', status: 'processing', note: 'Examen en cours.' })).code).toBe(200);
    expect(db.read('privacy_requests/other')).toMatchObject({ status: 'processing', processedBy: 'tester', response: 'Examen en cours.' });
  });
  it('numéro WhatsApp obligatoire : validé par pays et enregistré dans user_contacts', async () => {
    const { db, handler } = setup();
    expect((await invoke(handler, { action: 'contact-get' })).body).toEqual({ contact: null });
    const bad = await invoke(handler, { action: 'contact', phone: '+22177123456' });
    expect(bad.code).toBe(400); expect(db.read('user_contacts')).toBeNull();
    const ok = await invoke(handler, { action: 'contact', phone: '+221 77 123 45 67', uid: 'other' });
    expect(ok.code).toBe(200);
    expect(ok.body.contact).toMatchObject({ phone: '+221771234567', display: '+221 77 123 45 67', country: 'SN' });
    expect(Object.keys(db.read('user_contacts'))).toEqual(['tester']);
    expect(db.read('user_contacts/tester')).toMatchObject({ uid: 'tester', email: 'user@example.test', name: 'Utilisateur',
      phone: '+221771234567', waLink: 'https://wa.me/221771234567' });
    const createdAt = db.read('user_contacts/tester/createdAt');
    await invoke(handler, { action: 'contact', phone: '+33612345678' });
    expect(db.read('user_contacts/tester')).toMatchObject({ phone: '+33612345678', previousPhone: '+221771234567', createdAt });
    expect((await invoke(handler, { action: 'contact-get' })).body.contact.phone).toBe('+33612345678');
    expect((await invoke(handler)).body.contact.phone).toBe('+33612345678');
  });
  it('numéro révoqué par l’admin : redemandé, même numéro refusé, vérification gardée si inchangé', async () => {
    const { db, handler } = setup({ user_contacts: { tester: { uid: 'tester', email: 'user@example.test', createdAt: 1,
      previousPhone: '+221771234567', revoked: { phone: '+221771234567', at: 5, by: 'admin@example.test' } } } });
    expect((await invoke(handler, { action: 'contact-get' })).body).toEqual({ contact: null, revoked: { at: 5 } });
    const same = await invoke(handler, { action: 'contact', phone: '+221771234567' });
    expect(same.code).toBe(400); expect(same.body.reason).toBe('revoked');
    expect((await invoke(handler, { action: 'contact', phone: '+221781234567' })).code).toBe(200);
    expect(db.read('user_contacts/tester')).toMatchObject({ phone: '+221781234567', previousPhone: '+221771234567', createdAt: 1 });
    expect(db.read('user_contacts/tester/revoked')).toBeNull();
    expect((await invoke(handler, { action: 'contact-get' })).body).toEqual({ contact: expect.objectContaining({ phone: '+221781234567' }) });
    await db.ref('user_contacts/tester').update({ verifiedAt: 9, verifiedPhone: '+221781234567', verifiedBy: 'admin@example.test' });
    await invoke(handler, { action: 'contact', phone: '+221781234567' });
    expect(db.read('user_contacts/tester')).toMatchObject({ verifiedAt: 9, verifiedPhone: '+221781234567' });
    await invoke(handler, { action: 'contact', phone: '+221701234567' });
    expect(db.read('user_contacts/tester/verifiedAt')).toBeNull();
  });
});
