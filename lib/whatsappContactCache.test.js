import { beforeEach, describe, expect, it } from 'vitest';
import { contactNeedsCheck, markContactChecked, writeWhatsAppContact, CONTACT_RECHECK_MS } from './whatsappContactCache';

const store = new Map();
globalThis.localStorage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k), clear: () => store.clear() };

describe('revérification du numéro WhatsApp', () => {
  beforeEach(() => store.clear());
  it('sans numéro en cache : toujours vérifier', () => {
    markContactChecked('u1', 1000);
    expect(contactNeedsCheck('u1', 2000)).toBe(true);
  });
  it('numéro confirmé : pas de requête pendant 6 h, puis revérification', () => {
    writeWhatsAppContact('u1', '+221770000000');
    expect(contactNeedsCheck('u1', 1000)).toBe(true);
    markContactChecked('u1', 1000);
    expect(contactNeedsCheck('u1', 1000 + CONTACT_RECHECK_MS - 1)).toBe(false);
    expect(contactNeedsCheck('u1', 1000 + CONTACT_RECHECK_MS)).toBe(true);
    expect(contactNeedsCheck('u1', 500)).toBe(true); // horloge reculée
    expect(contactNeedsCheck('u2', 1000)).toBe(true); // autre compte
  });
});
