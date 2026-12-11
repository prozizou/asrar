import { describe, expect, it } from 'vitest';
import { plainPlugin, LOCAL_NOTIFICATION_METHODS } from './capacitorPlugin';

// Imitation du Proxy Capacitor : TOUTE propriété est une méthode native,
// « then » comprise, qui échoue si le natif ne la connaît pas.
const fakePlugin = () => new Proxy({}, {
  get: (_, name) => (...args) => {
    if (name === 'then') throw new Error('"LocalNotifications.then()" is not implemented on android');
    return Promise.resolve({ name, args });
  },
});

describe('Plugins Capacitor renvoyés par une fonction async', () => {
  it('le Proxy brut est pris pour une promesse et échoue', async () => {
    const get = async () => fakePlugin();
    await expect(get()).rejects.toThrow(/then\(\)" is not implemented/);
  });
  it('enveloppé, il se renvoie et ses méthodes marchent', async () => {
    const get = async () => plainPlugin(fakePlugin(), LOCAL_NOTIFICATION_METHODS);
    const ln = await get();
    expect(await ln.checkPermissions()).toEqual({ name: 'checkPermissions', args: [] });
    expect(await ln.schedule({ notifications: [] })).toEqual({ name: 'schedule', args: [{ notifications: [] }] });
    expect(ln.then).toBeUndefined();
  });
});
