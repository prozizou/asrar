// pages/api/asrar-chat-notify.js — Boutons des notifications web Asrar Chat,
// appelés par le service worker (public/sw.js) sans ouvrir l'application :
//   { token, op: "read" }                       → marquer la discussion comme lue
//   { token, op: "reply", text, replyTo? }      → répondre (saisie dans la
//                                                 notification, là où le navigateur l'offre)
// Le jeton (server/asrarChat/notifToken.js) limite l'appel à un membre et une
// discussion ; les règles habituelles s'appliquent (membre, suspension, blocage…).
const { app } = require("../../server/grant");
const { setCors, parseBody } = require("../../server/http");
const { rateLimit } = require("../../lib/rateLimit");
const { reportError } = require("../../server/log");
const { readNotifToken } = require("../../server/asrarChat/notifToken");
const chat = require("../../server/asrarChat/chat");

export default async function handler(req, res) {
  setCors(req, res);
  if (req.method === "OPTIONS") return res.status(204).end();
  if (req.method !== "POST") return res.status(405).json({ error: "Méthode non autorisée" });
  const body = parseBody(req);
  const claim = readNotifToken(body.token);
  if (!claim) return res.status(401).json({ error: "Lien de notification expiré. Ouvrez la discussion." });
  if (!rateLimit("ac-notify:" + claim.uid, 20, 60_000)) return res.status(429).json({ error: "Trop de requêtes, réessayez dans une minute." });
  const db = app().database();
  const user = { uid: claim.uid };
  try {
    if (body.op === "read") return res.status(200).json(await chat.markRead(db, user, { cid: claim.cid }));
    if (body.op === "reply") {
      const r = await chat.sendMessage(db, user, { cid: claim.cid, text: body.text, ...(body.replyTo ? { replyTo: body.replyTo } : {}) });
      return res.status(200).json({ ok: true, id: r.id });
    }
    return res.status(400).json({ error: "Action inconnue." });
  } catch (error) {
    if (error.statusCode) return res.status(error.statusCode).json({ error: error.message });
    reportError("asrar-chat-notify-action", error);
    return res.status(500).json({ error: "Erreur serveur." });
  }
}
