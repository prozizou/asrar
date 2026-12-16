// RTDB `user_contacts/{uid}` — numéro WhatsApp obligatoire de chaque
// utilisateur (lib/whatsappPhone.js, pages/api/account.js action « contact »).
// Lu par l'administration (admin-asrar-pro) pour contacter les membres sur
// WhatsApp. Écriture par le serveur uniquement (règles RTDB : aucun accès
// client direct).

/**
 * Enregistrement complet à écrire, en gardant la date de première saisie.
 * @param {any} previous valeur actuelle de user_contacts/{uid} (ou null)
 * @param {{ uid: string, email: string, name: string }} who
 * @param {{ e164: string, country: string, display: string, waLink: string }} phone validé
 * @param {number} now
 */
function contactRecord(previous, who, phone, now) {
  const createdAt = previous && Number.isFinite(previous.createdAt) ? previous.createdAt : now;
  const changed = !previous || previous.phone !== phone.e164;
  const record = {
    uid: who.uid, email: who.email || "", name: String(who.name || "").slice(0, 80),
    phone: phone.e164, country: phone.country || "", display: phone.display, waLink: phone.waLink,
    createdAt, updatedAt: now,
  };
  // Ancien numéro conservé (un seul niveau) : l'admin retrouve la personne
  // si elle change de numéro.
  const previousPhone = changed ? previous && (previous.phone || previous.previousPhone) : previous && previous.previousPhone;
  if (previousPhone) record.previousPhone = previousPhone;
  // Vérification par l'administration (admin-asrar-pro : « Vérifier sur
  // WhatsApp ») : conservée tant que le numéro ne change pas.
  if (!changed && previous && previous.verifiedPhone === phone.e164 && Number.isFinite(previous.verifiedAt)) {
    record.verifiedAt = previous.verifiedAt; record.verifiedPhone = previous.verifiedPhone;
    if (previous.verifiedBy) record.verifiedBy = previous.verifiedBy;
  }
  return record;
}

/**
 * Numéro révoqué par l'administration (numéro faux, pas sur WhatsApp…) :
 * le membre doit en saisir un autre à sa prochaine ouverture de l'app, et ne
 * peut pas redonner le même.
 * @param {any} value valeur de user_contacts/{uid}
 * @returns {{ phone: string, at: number } | null}
 */
function revokedContact(value) {
  const r = value && !value.phone && value.revoked;
  if (!r || typeof r.phone !== "string") return null;
  return { phone: r.phone, at: Number(r.at) || 0 };
}

/** Partie renvoyée au client (pas de champs internes). */
function publicContact(value) {
  if (!value || typeof value.phone !== "string" || !value.phone) return null;
  return { phone: value.phone, display: typeof value.display === "string" ? value.display : value.phone,
    country: typeof value.country === "string" ? value.country : "", updatedAt: Number(value.updatedAt) || null };
}

module.exports = { contactRecord, publicContact, revokedContact };
