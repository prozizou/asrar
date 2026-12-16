// api/notification-reply.js — Réponse tapée directement dans une notification
// Android (bouton « Répondre », android/.../NotificationReplyReceiver.java).
//
// Body (JSON) : { token, text }
//   token : jeton de réponse signé reçu avec la notification
//           (server/notificationReply.js) — désigne le compte ET la discussion ;
//   text  : la réponse (texte seul).
// Le message est publié par les MÊMES actions que l'application
// (asrar-chat « msg.send », zikr « sendMessage ») avec le compte du jeton :
// appartenance, blocages, suspension, limites et notifications identiques.
const { setCors, parseBody } = require("../../server/http");
const { app } = require("../../server/grant");
const { TRUSTED_USER } = require("../../server/access");
const { verifyReplyToken } = require("../../server/notificationReply");
const { rateLimit } = require("../../lib/rateLimit");
const { reportError } = require("../../server/log");

const MAX_TEXT = 2000;

// Appel interne d'un handler d'API : réponse capturée au lieu d'être envoyée.
async function callApi(handler, user, body) {
  const out = { status: 200, body: null };
  const res = {
    setHeader() {}, getHeader() {}, end() { return this; },
    status(code) { out.status = code; return this; },
    json(value) { out.body = value; return this; },
  };
  await handler({ method: "POST", headers: {}, query: {}, body, [TRUSTED_USER]: user }, res);
  return out;
}

export default async function handler(req, res) {
  setCors(req, res);
  res.setHeader("Cache-Control", "no-store");
  if (req.method === "OPTIONS") return res.status(204).end();
  if (req.method !== "POST") return res.status(405).json({ error: "Méthode non autorisée" });

  const { token, text } = parseBody(req);
  const target = verifyReplyToken(token);
  if (!target) return res.status(401).json({ error: "Notification expirée : ouvrez l’application pour répondre." });
  const message = typeof text === "string" ? text.trim() : "";
  if (!message) return res.status(400).json({ error: "Message vide." });
  if (message.length > MAX_TEXT) return res.status(400).json({ error: "Message trop long." });
  if (!rateLimit("notif-reply:" + target.uid, 20, 60_000)) return res.status(429).json({ error: "Trop de réponses, réessayez dans une minute." });

  try {
    // Compte toujours valide (non désactivé, e-mail vérifié), comme verifyUser.
    const account = await app().auth().getUser(target.uid);
    if (account.disabled || !account.email || account.emailVerified !== true) return res.status(403).json({ error: "Compte indisponible." });
    const user = { uid: account.uid, email: account.email, name: account.displayName || "", picture: account.photoURL || "" };

    const result = target.k === "ac"
      ? await callApi((await import("./asrar-chat")).default, user, { action: "msg.send", cid: target.t, text: message })
      : await callApi((await import("./zikr")).default, user, { action: "sendMessage", groupId: target.t, text: message });
    return res.status(result.status).json(result.status === 200 ? { ok: true } : { error: result.body?.error || "Envoi impossible." });
  } catch (e) {
    await reportError("notification-reply", e, { uid: target.uid, kind: target.k });
    return res.status(500).json({ error: "Envoi impossible. Ouvrez l’application pour répondre." });
  }
}
