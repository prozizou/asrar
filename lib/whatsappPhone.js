// lib/whatsappPhone.js — Numéro WhatsApp OBLIGATOIRE de chaque utilisateur
// (demande : « exiger l'entrée du numéro de téléphone à tout utilisateur pour
// que l'administration puisse capter les gens et interagir avec eux sur
// WhatsApp »). La session se fait par e-mail (Google) : le numéro est demandé
// juste après la connexion (components/WhatsAppPhoneGate.tsx), validé ici,
// puis enregistré par le serveur dans RTDB `user_contacts/{uid}`
// (pages/api/account.js, action « contact »).
//
// Logique PURE, partagée client/serveur — le serveur refait TOUJOURS la
// validation (le client ne sert qu'au retour immédiat).
//
// Validation par pays (libphonenumber-js, métadonnées complètes « max ») :
// longueur ET plage de numéros attribuée — un numéro « +221 77 123 45 6 »
// (un chiffre manquant) ou un fixe « +221 33 … » est refusé, là où l'ancien
// contrôle (normalizePhone : 8 à 15 chiffres) l'acceptait. WhatsApp ne
// fonctionnant qu'avec un numéro capable de recevoir un SMS ou un appel, les
// fixes, numéros surtaxés, gratuits, etc. sont refusés ; les numéros dont le
// type n'est pas distinguable (FIXED_LINE_OR_MOBILE : États-Unis, Canada…)
// ou sans type connu sont acceptés.
import { parsePhoneNumberFromString } from 'libphonenumber-js/max';
import { composePhone } from './phoneCountries';

const ACCEPTED_TYPES = new Set(['MOBILE', 'FIXED_LINE_OR_MOBILE', 'PERSONAL_NUMBER', 'VOIP', undefined]);

/**
 * Valide un numéro WhatsApp saisi en deux champs (pays + numéro local) ou en
 * un seul (numéro complet « +… » / « 00… », iso ignoré).
 * @param {string} iso code pays ISO choisi (ex. 'SN')
 * @param {string} local saisie de l'utilisateur
 * @returns {{ ok: true, e164: string, country: string, display: string, waLink: string }
 *   | { ok: false, reason: 'empty' | 'invalid' | 'not-mobile', message: string }}
 */
export function validateWhatsAppPhone(iso, local) {
  const raw = String(local == null ? '' : local).trim();
  if (!raw) return { ok: false, reason: 'empty', message: 'Saisissez votre numéro WhatsApp.' };
  const composed = composePhone(iso, raw);
  const candidate = composed.startsWith('00') ? '+' + composed.slice(2) : composed;
  // Numéro local : règles nationales du pays choisi (libphonenumber) — le 0
  // de tête fait partie du numéro en Côte d'Ivoire (10 chiffres depuis 2021),
  // au Bénin (« 01… » depuis 2024) ou au Congo, alors qu'il se retire en
  // France ou au Maroc. Retour utilisateurs du 29/12/2026 : « 07 07 99 89 88 »
  // (+225) était refusé. Repli : composition indicatif + chiffres.
  const international = /^(\+|00)/.test(raw);
  const national = !international && iso ? parsePhoneNumberFromString(raw.replace(/[^\d]/g, ''), /** @type {any} */ (String(iso).toUpperCase())) : undefined;
  const parsed = national && national.isValid() ? national
    : candidate ? parsePhoneNumberFromString(candidate.replace(/[^\d+]/g, '')) : undefined;
  if (!parsed || !parsed.isValid()) {
    return { ok: false, reason: 'invalid', message: 'Numéro invalide pour ce pays : vérifiez le nombre de chiffres.' };
  }
  if (!ACCEPTED_TYPES.has(parsed.getType())) {
    return { ok: false, reason: 'not-mobile', message: 'Ce numéro semble être un fixe : indiquez votre numéro mobile WhatsApp.' };
  }
  const e164 = parsed.number;
  return { ok: true, e164, country: parsed.country || '', display: parsed.formatInternational(), waLink: waMeLink(e164) };
}

/** Valide un numéro déjà au format international (côté serveur). */
export function validateE164(value) {
  return validateWhatsAppPhone('', String(value == null ? '' : value).trim());
}

/** Lien de discussion WhatsApp officiel (https://wa.me/<chiffres>). */
export function waMeLink(e164, text) {
  const digits = String(e164 || '').replace(/\D/g, '');
  if (!digits) return '';
  return 'https://wa.me/' + digits + (text ? '?text=' + encodeURIComponent(text) : '');
}
