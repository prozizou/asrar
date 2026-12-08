import { describe, expect, it } from 'vitest';
import { database, runtime, invoke } from './support/runtime';

const H = 3600_000;
const NOW = Date.UTC(2026, 11, 8, 18);

describe('Notifications effacées au bout de 24 h', () => {
  it('une nouvelle notification efface celles de plus de 24 h, lues ou non', async () => {
    const db = database({ notifications: { tester: {
      vieille: { read: true, createdAt: NOW - 30 * H }, nonLue: { read: false, createdAt: NOW - 25 * H },
      sansDate: { read: false }, recente: { read: false, createdAt: NOW - 2 * H },
    } } });
    const store = runtime(db)('server/notificationStore.js');
    const id = await store.storeNotification(db, 'tester', { read: false, createdAt: NOW }, null, NOW);
    expect(Object.keys(db.read('notifications/tester')).sort()).toEqual([id, 'recente'].sort());
  });

  it('le centre de notifications efface et masque les anciennes', async () => {
    const now = Date.now();
    const db = database({ notifications: { tester: {
      a: { read: false, createdAt: now - 26 * H, body: 'Hier' }, b: { read: false, createdAt: now - H, body: 'Aujourd’hui' },
    } } });
    const res = await invoke(runtime(db)('pages/api/notifications.js').default, { action: 'list' });
    expect(res.body.items.map((i) => i.id)).toEqual(['b']);
    expect(res.body.unread).toBe(1);
    expect(db.read('notifications/tester/a')).toBeNull();
  });

  it('le cron parcourt tous les comptes par lots, même inactifs', async () => {
    const users = Object.fromEntries(Array.from({ length: 5 }, (_, u) => ['u' + u, {
      old: { createdAt: NOW - 48 * H }, keep: { createdAt: NOW - H },
    }]));
    const db = database({ notifications: users });
    const store = runtime(db)('server/notificationStore.js');
    expect(await store.sweepExpiredNotifications(db, NOW, 2)).toEqual({ users: 2, removed: 2 });
    expect(db.read('notifications/u0/old')).toBeNull();
    expect(db.read('notifications/u2/old')).not.toBeNull();
    expect(await store.sweepExpiredNotifications(db, NOW, 2)).toEqual({ users: 2, removed: 2 });
    expect(await store.sweepExpiredNotifications(db, NOW, 2)).toEqual({ users: 1, removed: 1 });
    // Fin atteinte : le balayage suivant repart du début.
    expect(db.read('cron_health/notification_sweep/cursor')).toBeNull();
    for (let u = 0; u < 5; u++) expect(Object.keys(db.read('notifications/u' + u))).toEqual(['keep']);
  });

  it('les tâches d’envoi terminées sont effacées après 24 h', async () => {
    const db = database({ notification_jobs: {
      fini: { status: 'completed', finishedAt: NOW - 25 * H }, recent: { status: 'completed', finishedAt: NOW - H },
      attente: { status: 'queued', finishedAt: 0, availableAt: NOW + H },
    } });
    await runtime(db)('server/notificationWorker.js').cleanupNotificationJobs(db, NOW);
    expect(Object.keys(db.read('notification_jobs')).sort()).toEqual(['attente', 'recent']);
  });
});
