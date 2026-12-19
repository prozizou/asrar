import { describe, expect, it } from 'vitest';
import { pushGateMode } from './pushGate';

describe('pushGateMode', () => {
  it('exige l’autorisation tant qu’elle n’est pas accordée, même après « plus tard »', () => {
    expect(pushGateMode({ state: 'unsubscribed', permission: 'default', snoozed: true })).toBe('required');
    expect(pushGateMode({ state: 'denied', permission: 'denied', snoozed: true })).toBe('required');
  });
  it('autorisation accordée mais appareil non abonné : proposition fermable, mise en veille respectée', () => {
    expect(pushGateMode({ state: 'unsubscribed', permission: 'granted', snoozed: false })).toBe('optional');
    expect(pushGateMode({ state: 'unsubscribed', permission: 'granted', snoozed: true })).toBe('none');
  });
  it('rien quand l’appareil est abonné, non pris en charge ou l’état inconnu', () => {
    for (const state of ['subscribed', 'unsupported', null]) expect(pushGateMode({ state, permission: 'default', snoozed: false })).toBe('none');
  });
});
