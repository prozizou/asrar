const { app } = require("../../server/grant");
const { verifyUser, getAccessStatus, isAdmin } = require("../../server/access");
const { setCors, parseBody } = require("../../server/http");
const { rateLimit } = require("../../lib/rateLimit");
const { reportError } = require("../../server/log");
const { accountSummary, availableExport, requestPrivacy } = require("../../server/accountData");
const { whatsappReady } = require("../../server/whatsapp");
const { normalizePhone } = require("../../lib/zikrLogic");
const { contactRecord, publicContact, revokedContact } = require("../../server/userContacts");

export default async function handler(req, res) {
  setCors(req, res); res.setHeader("Cache-Control", "no-store");
  if (req.method === "OPTIONS") return res.status(204).end();
  if (req.method !== "POST") return res.status(405).json({ error: "Méthode non autorisée." });
  const body = parseBody(req);
  let user;
  try { user = await verifyUser(body.idToken); }
  catch (error) { return res.status(error.statusCode || 401).json({ error: error.message }); }
  if (!rateLimit("account:" + user.uid, 30, 60000)) return res.status(429).json({ error: "Trop de demandes. Patientez une minute." });
  try {
    const admin = app(), db = admin.database(), action = body.action || "summary";
    // Vérification de révocation (aller-retour vers Firebase Auth, ≈ 1 s) :
    // seulement pour les écritures et les données personnelles. Les lectures
    // appelées à chaque ouverture (contact-get, summary) s'en passaient
    // déjà côté jeton (verifyUser) — diagnostic du 24/12/2026 : /api/account
    // à 1,5 s même en 4G, sur toutes les pages.
    const SENSITIVE = ["export", "request-privacy", "profile", "contact", "privacy-update", "settings", "whatsapp"];
    let token;
    if (SENSITIVE.includes(action)) {
      try { token = await admin.auth().verifyIdToken(body.idToken, true); }
      catch { return res.status(401).json({ error: "Reconnectez-vous pour accéder à votre compte.", code: "RECENT_LOGIN_REQUIRED" }); }
    }
    if (["export", "request-privacy"].includes(action)) {
      if (!Number.isFinite(token.auth_time) || Date.now() / 1000 - token.auth_time > 900) {
        return res.status(401).json({ error: "Reconnectez-vous pour confirmer cette action sur vos données.", code: "RECENT_LOGIN_REQUIRED" });
      }
    }
    // Numéro WhatsApp obligatoire (components/WhatsAppPhoneGate.tsx) :
    // lecture légère, appelée à chaque ouverture de l'app.
    if (action === "contact-get") {
      const snap = await db.ref("user_contacts/" + user.uid).once("value");
      const revoked = revokedContact(snap.val());
      return res.json({ contact: publicContact(snap.val()), ...(revoked ? { revoked: { at: revoked.at } } : {}) });
    }
    if (action === "contact") {
      // Import dynamique : libphonenumber-js est un module ESM que Next charge
      // de façon asynchrone côté serveur (un require() rendrait une promesse).
      const { validateE164 } = await import("../../lib/whatsappPhone");
      const checked = validateE164(typeof body.phone === "string" ? body.phone : "");
      if (!checked.ok) return res.status(400).json({ error: checked.message, reason: checked.reason });
      const ref = db.ref("user_contacts/" + user.uid);
      const [previous, account] = await Promise.all([ref.once("value"), admin.auth().getUser(user.uid)]);
      const revoked = revokedContact(previous.val());
      if (revoked && revoked.phone === checked.e164) {
        return res.status(400).json({ error: "Ce numéro a été refusé par l’administration : il ne correspond pas à un compte WhatsApp. Indiquez votre vrai numéro WhatsApp.", reason: "revoked" });
      }
      const record = contactRecord(previous.val(), { uid: user.uid, email: user.email, name: account.displayName || "" }, checked, Date.now());
      await ref.set(record);
      return res.json({ ok: true, contact: publicContact(record) });
    }
    if (action === "summary" || action === "export") {
      const [account, access] = await Promise.all([admin.auth().getUser(user.uid), getAccessStatus(user)]);
      const summary = await accountSummary(db, user, account, access);
      return res.json(action === "export" ? await availableExport(db, user, summary) : summary);
    }
    if (action === "profile") {
      const name = typeof body.name === "string" ? body.name.trim() : "";
      if (!name || name.length > 80 || /[\u0000-\u001f]/.test(name)) return res.status(400).json({ error: "Indiquez un nom de 1 à 80 caractères." });
      await admin.auth().updateUser(user.uid, { displayName: name });
      return res.json({ ok: true });
    }
    if (["privacy-list", "privacy-update"].includes(action)) {
      if (!(await isAdmin(user))) return res.status(403).json({ error: "Accès administrateur requis." });
      if (action === "privacy-list") {
        const snap = await db.ref("privacy_requests").orderByChild("status").startAt("pending").endAt("processing").limitToFirst(50).once("value");
        const items = []; snap.forEach((child) => { items.push(child.val()); });
        return res.json({ items });
      }
      const { isValidKey } = require("../../server/http");
      if (!isValidKey(body.uid) || !["processing", "completed", "rejected"].includes(body.status) ||
          typeof body.note !== "string" || body.note.trim().length < 3 || body.note.length > 1000) {
        return res.status(400).json({ error: "Indiquez une réponse et un statut valides." });
      }
      const tx = await db.ref("privacy_requests/" + body.uid).transaction((current) => {
        if (!current) return null;
        if (!["pending", "processing"].includes(current.status)) return;
        return { ...current, status: body.status, response: body.note.trim(), processedBy: user.uid, updatedAt: Date.now() };
      });
      return res.status(tx.committed && tx.snapshot.exists() ? 200 : 409).json({ ok: tx.committed && tx.snapshot.exists() });
    }
    if (action === "settings") {
      if (typeof body.analytics !== "boolean" || typeof body.pushEnabled !== "boolean") return res.status(400).json({ error: "Réglages invalides." });
      // Champ par champ : ne pas effacer les autres réglages (WhatsApp).
      const base = "account_settings/" + user.uid;
      await db.ref().update({ [base + "/analytics"]: body.analytics, [base + "/pushEnabled"]: body.pushEnabled, [base + "/updatedAt"]: Date.now(),
        ...(!body.pushEnabled ? { ["push_subscriptions/" + user.uid]: null, ["fcm_devices/" + user.uid]: null } : {}) });
      return res.json({ ok: true });
    }
    if (action === "whatsapp") {
      // Notifications par le compte WhatsApp ASRAR PRO (server/whatsapp.js) :
      // accord explicite + numéro au format international.
      if (typeof body.enabled !== "boolean") return res.status(400).json({ error: "Réglage invalide." });
      const phone = normalizePhone(body.phone);
      if (body.enabled && !phone) return res.status(400).json({ error: "Numéro invalide : indiquez le format international (ex. +221770000000)." });
      if (body.enabled && !whatsappReady()) return res.status(503).json({ error: "Les notifications WhatsApp ne sont pas encore disponibles." });
      await db.ref("account_settings/" + user.uid + "/whatsapp").set(body.enabled || phone
        ? { enabled: body.enabled, phone: phone || "", ...(body.enabled ? { consentAt: Date.now() } : {}), updatedAt: Date.now() }
        : null);
      return res.json({ ok: true });
    }
    if (action === "request-privacy") return res.json({ request: await requestPrivacy(db, user, body.kind) });
    return res.status(400).json({ error: "Action inconnue." });
  } catch (error) {
    await reportError("account", error, { uid: user.uid });
    return res.status(error.statusCode || 503).json({ error: error.statusCode ? error.message : "Vos données sont temporairement indisponibles. Réessayez dans un instant." });
  }
}
