// public/sw.js : boutons « Répondre » / « Marquer comme lu » des notifications
// Asrar Chat (jeton : server/asrarChat/notifToken.js).
import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

function loadSw() {
  const listeners = {};
  const fetched = [], opened = [], shown = [];
  const self = {
    addEventListener: (name, fn) => { listeners[name] = fn; },
    skipWaiting: () => Promise.resolve(),
    clients: { claim: () => Promise.resolve(), matchAll: async () => [], openWindow: async (url) => { opened.push(url); } },
    registration: { showNotification: async (title, options) => { shown.push({ title, options }); } },
    location: { origin: 'https://www.asrarpro.com' },
  };
  const context = { self, caches: { open: async () => ({}), keys: async () => [] }, URL, console, Promise, Date,
    fetch: async (url, init) => { fetched.push({ url, body: JSON.parse(init.body) }); return { ok: true }; } };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../public/sw.js'), 'utf8'), context);
  const fire = async (name, event) => {
    const waits = [];
    listeners[name]({ ...event, waitUntil: (p) => waits.push(p) });
    await Promise.all(waits);
  };
  return { fire, fetched, opened, shown };
}

const chat = { cid: 'c1', mid: 'm1', token: 'jeton' };
const click = (action, reply) => ({ action, reply, notification: { close() {}, data: { url: '/asrar-chat?c=c1', chat } } });

describe('Notifications Asrar Chat du service worker', () => {
  it('affiche « Répondre » et « Marquer comme lu » pour un message', async () => {
    const sw = loadSw();
    const push = (data) => ({ data: { json: () => data } });
    await sw.fire('push', push({ title: 'Wassi', body: 'Salam', url: '/asrar-chat?c=c1', tag: 'asrar_chat:c1', chat, icon: 'https://img.test/a.jpg' }));
    expect(sw.shown[0].options.icon).toBe('https://img.test/a.jpg');
    expect(sw.shown[0].options.actions.map((a) => a.action)).toEqual(['reply', 'read']);
    expect(sw.shown[0].options.actions[0].type).toBe('text');
    await sw.fire('push', push({ title: 'Doc', body: 'x', url: '/', tag: 'document' }));
    expect(sw.shown[1].options.actions).toBeUndefined();
    expect(sw.shown[1].options.icon).toBe('/assets/icon-192.png');
  });

  it('« Marquer comme lu » n’ouvre pas l’app ; « Répondre » envoie ou ouvre la discussion', async () => {
    const sw = loadSw();
    await sw.fire('notificationclick', click('read'));
    expect(sw.fetched).toEqual([{ url: '/api/asrar-chat-notify', body: { token: 'jeton', op: 'read' } }]);
    expect(sw.opened).toEqual([]);
    // Saisie dans la notification (navigateurs qui l'offrent).
    await sw.fire('notificationclick', click('reply', ' Malikoum salam '));
    expect(sw.fetched[1].body).toEqual({ token: 'jeton', op: 'reply', text: 'Malikoum salam', replyTo: 'm1' });
    // Sans zone de saisie (Chrome Android) : discussion ouverte, message cité.
    await sw.fire('notificationclick', click('reply'));
    expect(sw.opened).toEqual(['/asrar-chat?c=c1&rep=m1']);
    await sw.fire('notificationclick', click(''));
    expect(sw.opened[1]).toBe('/asrar-chat?c=c1');
  });
});
