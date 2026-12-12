import { describe, expect, it } from 'vitest';
import { shouldRegister, markRegistered, forgetRegistration, REGISTER_EVERY_MS } from './registrationThrottle';

function memory() {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), m };
}

describe('Enregistrement des appareils push', () => {
  it('n’envoie le même compte et le même jeton qu’une fois par période', () => {
    const s = memory(), now = 1_000_000;
    expect(shouldRegister(s, 'fcm', 'u1', 'token-A', now)).toBe(true);
    markRegistered(s, 'fcm', 'u1', 'token-A', now);
    expect(shouldRegister(s, 'fcm', 'u1', 'token-A', now + 60_000)).toBe(false);
    expect(shouldRegister(s, 'fcm', 'u1', 'token-A', now + REGISTER_EVERY_MS)).toBe(true);
  });
  it('réenregistre aussitôt après un changement de compte ou de jeton', () => {
    const s = memory(), now = 1_000_000;
    markRegistered(s, 'fcm', 'u1', 'token-A', now);
    expect(shouldRegister(s, 'fcm', 'u2', 'token-A', now + 1)).toBe(true);
    expect(shouldRegister(s, 'fcm', 'u1', 'token-B', now + 1)).toBe(true);
    expect(shouldRegister(s, 'web', 'u1', 'token-A', now + 1)).toBe(true);
  });
  it('ne stocke jamais le jeton en clair et se réinitialise', () => {
    const s = memory();
    markRegistered(s, 'fcm', 'u1', 'secret-device-token', 5);
    expect([...s.m.values()].join()).not.toContain('secret-device-token');
    forgetRegistration(s, 'fcm');
    expect(shouldRegister(s, 'fcm', 'u1', 'secret-device-token', 6)).toBe(true);
  });
  it('enregistre quand le stockage est indisponible ou corrompu', () => {
    expect(shouldRegister(null, 'fcm', 'u1', 't')).toBe(true);
    const s = memory(); s.setItem('asrar_reg_fcm', '{oops');
    expect(shouldRegister(s, 'fcm', 'u1', 't')).toBe(true);
  });
});
