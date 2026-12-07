import { describe, expect, it } from 'vitest';
import { database, runtime, invoke } from './support/runtime';

const user = { uid: 'visitor', email: 'visitor@example.test' };
const track = (db, body) => invoke(runtime(db, { user })('pages/api/track.js').default, body);

describe('Publicités retirées : anciens compteurs (/api/track, type ad_stats)', () => {
  it('répond 200 sans rien écrire (anciennes versions de l’app)', async () => {
    const db = database();
    const body = { type: 'ad_stats', adStats: { opened: 5, quick: 2, closed: 1, open: 2 } };
    expect((await track(db, body)).code).toBe(200);
    expect(db.read('analytics/ads')).toBeNull();
    expect(db.read('analytics/visits')).toBeNull();
    expect(db.read('activity_feed')).toBeNull();
    expect(db.read('user_sessions')).toBeNull();
  });
});
