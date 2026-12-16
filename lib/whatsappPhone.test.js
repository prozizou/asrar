import { describe, expect, it } from 'vitest';
import { validateWhatsAppPhone, validateE164, waMeLink } from './whatsappPhone';

describe('Numéro WhatsApp obligatoire : validation par pays', () => {
  it('accepte un mobile sénégalais saisi sans indicatif, avec espaces', () => {
    expect(validateWhatsAppPhone('SN', '77 123 45 67')).toMatchObject({
      ok: true, e164: '+221771234567', country: 'SN', display: '+221 77 123 45 67', waLink: 'https://wa.me/221771234567',
    });
  });
  it('accepte le numéro complet (+ ou 00), qui prime sur le pays choisi', () => {
    expect(validateWhatsAppPhone('SN', '+33 6 12 34 56 78')).toMatchObject({ ok: true, e164: '+33612345678', country: 'FR' });
    expect(validateWhatsAppPhone('SN', '0033612345678')).toMatchObject({ ok: true, e164: '+33612345678' });
  });
  it('retire le 0 national (France) et l’indicatif répété', () => {
    expect(validateWhatsAppPhone('FR', '06 12 34 56 78')).toMatchObject({ ok: true, e164: '+33612345678' });
    expect(validateWhatsAppPhone('SN', '221771234567')).toMatchObject({ ok: true, e164: '+221771234567' });
  });
  it('refuse un chiffre manquant ou en trop', () => {
    expect(validateWhatsAppPhone('SN', '77 123 45 6')).toMatchObject({ ok: false, reason: 'invalid' });
    expect(validateWhatsAppPhone('SN', '77 123 45 678')).toMatchObject({ ok: false, reason: 'invalid' });
  });
  it('refuse un fixe (WhatsApp exige un mobile) et une saisie vide', () => {
    expect(validateWhatsAppPhone('FR', '01 23 45 67 89')).toMatchObject({ ok: false, reason: 'not-mobile' });
    expect(validateWhatsAppPhone('SN', '   ')).toMatchObject({ ok: false, reason: 'empty' });
    expect(validateWhatsAppPhone('SN', 'abc')).toMatchObject({ ok: false });
  });
  it('serveur : ne valide que le format international', () => {
    expect(validateE164('+221771234567')).toMatchObject({ ok: true });
    expect(validateE164('771234567')).toMatchObject({ ok: false });
  });
  it('lien wa.me avec message optionnel', () => {
    expect(waMeLink('+221 77 123 45 67', 'Salam')).toBe('https://wa.me/221771234567?text=Salam');
    expect(waMeLink('')).toBe('');
  });
});
