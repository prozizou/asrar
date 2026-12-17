import { describe, expect, it } from 'vitest';
import { isRetrySafe, isTransientFailure } from './apiRetry';

describe('Nouvelle tentative des appels API', () => {
  it('ne concerne que les lectures et enregistrements idempotents', () => {
    expect(isRetrySafe('check-access', {})).toBe(true);
    expect(isRetrySafe('notifications', { action: 'badge' })).toBe(true);
    expect(isRetrySafe('notifications', { action: 'markRead' })).toBe(false);
    expect(isRetrySafe('push-fcm-register', { action: 'register' })).toBe(true);
    expect(isRetrySafe('push-fcm-register', { action: 'unregister' })).toBe(false);
    expect(isRetrySafe('asrar-chat', { action: 'msg.send' })).toBe(false);
    expect(isRetrySafe('list-content', { kind: 'product' })).toBe(false);
    expect(isRetrySafe('account', { action: 'contact-get' })).toBe(true);
    expect(isRetrySafe('account', {})).toBe(true);
    expect(isRetrySafe('account', { action: 'contact-set' })).toBe(false);
    expect(isRetrySafe('account', { action: 'delete' })).toBe(false);
  });
  it('après une coupure réseau, un corps illisible ou un délai dépassé', () => {
    expect(isTransientFailure({ status: 0 })).toBe(true);
    expect(isTransientFailure({ status: 200, invalidResponse: true })).toBe(true);
    expect(isTransientFailure({ status: 0, timeout: true })).toBe(true);
    expect(isTransientFailure({ status: 500 })).toBe(false);
    expect(isTransientFailure({ status: 401 })).toBe(false);
  });
});
