// server/asrarChat/notifToken.js — Jeton des boutons de notification Asrar
// Chat (« Marquer comme lu », réponse depuis la notification). Le service
// worker n'a pas de session Firebase : chaque notification web porte un jeton
// signé (HMAC-SHA256) limité à UN membre et UNE discussion, valable 7 jours.
// Clé : CHAT_NOTIF_SECRET, sinon dérivée de secrets serveur existants ;
// sans aucune clé, pas de jeton (la notification garde son seul clic).
const crypto = require("crypto");

const TTL_MS = 7 * 86400000;

function secret() {
  const raw = process.env.CHAT_NOTIF_SECRET || process.env.FIREBASE_SERVICE_ACCOUNT || process.env.VAPID_PRIVATE_KEY || "";
  return raw ? crypto.createHash("sha256").update("asrar-chat-notif:" + raw).digest() : null;
}

const sign = (key, data) => crypto.createHmac("sha256", key).update(data).digest("base64url");

function makeNotifToken(uid, cid, now = Date.now()) {
  const key = secret();
  if (!key || !uid || !cid) return "";
  const data = `${uid}.${cid}.${(now + TTL_MS).toString(36)}`;
  return data + "." + sign(key, data);
}

/** @returns {{ uid: string, cid: string } | null} */
function readNotifToken(token, now = Date.now()) {
  const key = secret();
  const parts = String(token || "").split(".");
  if (!key || parts.length !== 4) return null;
  const [uid, cid, exp, sig] = parts;
  const expected = sign(key, `${uid}.${cid}.${exp}`);
  const a = Buffer.from(sig), b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  if (!(parseInt(exp, 36) > now)) return null;
  return { uid, cid };
}

module.exports = { makeNotifToken, readNotifToken, NOTIF_TOKEN_TTL_MS: TTL_MS };
