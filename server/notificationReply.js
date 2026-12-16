// Réponse directe depuis une notification Android (bouton « Répondre »).
//
// La notification d'un message (Asrar-chat, discussion de Zikr collectif)
// porte un JETON DE RÉPONSE signé (HMAC) propre au destinataire et à la
// discussion : l'application Android (AsrarMessagingService) l'envoie avec
// le texte tapé à pages/api/notification-reply.js, sans ouvrir l'application
// ni la WebView (aucun jeton Firebase disponible côté natif). Le jeton ne
// permet QUE de répondre dans CETTE discussion, au nom de CE compte, pendant
// REPLY_TTL_MS ; l'appartenance et les blocages sont revérifiés à l'envoi
// par les mêmes fonctions que l'application.
const crypto = require("crypto");

const REPLY_TTL_MS = 3 * 24 * 60 * 60 * 1000;
const KINDS = ["ac", "zikr"];
const KEY_RE = /^[A-Za-z0-9_-]{1,128}$/;

function replySecret(env = process.env) {
  if (env.NOTIF_REPLY_SECRET) return String(env.NOTIF_REPLY_SECRET);
  // Repli : dérivé du compte de service (jamais exposé), sans nouvelle variable.
  if (env.FIREBASE_SERVICE_ACCOUNT) return crypto.createHash("sha256").update("notif-reply:" + env.FIREBASE_SERVICE_ACCOUNT).digest("hex");
  return "";
}

const b64 = (buf) => Buffer.from(buf).toString("base64url");
const mac = (secret, data) => crypto.createHmac("sha256", secret).update(data).digest();

/** Cible de réponse d'une notification ({ k: 'ac'|'zikr', t: cid|gid }), ou null. */
function replyTarget(meta) {
  const r = meta && meta.reply;
  return r && KINDS.includes(r.k) && KEY_RE.test(String(r.t || "")) ? { k: r.k, t: String(r.t) } : null;
}

/** Jeton signé pour `uid` sur `target`, ou "" si aucun secret n'est configuré. */
function signReplyToken(uid, target, now = Date.now(), env = process.env) {
  const secret = replySecret(env);
  if (!secret || !KEY_RE.test(String(uid || "")) || !replyTarget({ reply: target })) return "";
  const body = b64(JSON.stringify({ u: uid, k: target.k, t: target.t, e: now + REPLY_TTL_MS }));
  return body + "." + b64(mac(secret, body));
}

/** { uid, k, t } si le jeton est authentique et non expiré, sinon null. */
function verifyReplyToken(token, now = Date.now(), env = process.env) {
  const secret = replySecret(env);
  if (!secret || typeof token !== "string" || token.length > 1024) return null;
  const [body, sig] = token.split(".");
  if (!body || !sig) return null;
  const expected = mac(secret, body);
  let given;
  try { given = Buffer.from(sig, "base64url"); } catch { return null; }
  if (given.length !== expected.length || !crypto.timingSafeEqual(given, expected)) return null;
  let p;
  try { p = JSON.parse(Buffer.from(body, "base64url").toString("utf8")); } catch { return null; }
  if (!p || !KEY_RE.test(String(p.u || "")) || !replyTarget({ reply: p }) || !(Number(p.e) > now)) return null;
  return { uid: p.u, k: p.k, t: p.t };
}

module.exports = { REPLY_TTL_MS, replySecret, replyTarget, signReplyToken, verifyReplyToken };
