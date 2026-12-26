// api/book-social.js — Likes & commentaires des livres Almaqtab (utilisateurs connectés).
//
// Stockage :
//   book_likes/{bookKey}/{uid}      = true
//   book_comments/{bookKey}/{push}  = { uid, name?, nameSource?, photo?, text, at }
//
// Body (JSON) : { idToken, action, bookKey?, keys?, text? }
//   action="counts"  { keys:[...] } → { stats: { key:{likes,liked,comments} } }
//   action="list"    { bookKey }    → { likes, liked, comments:[{id,name,photo,text,at}] } (chronologique)
//   action="like"    { bookKey }    → bascule → { likes, liked }
//   action="comment" { bookKey,text,replyTo?}→ { ok, comment:{id,name,photo,text,at,likes,liked,replyTo?} }
//   action="comment-like" { bookKey, commentId } → bascule → { likes, liked }
//   Commentaire : likes/{uid} = horodatage ; replyTo = id du commentaire cité.

const { verifyUser } = require("../../server/access");
// Compteurs de la bibliothèque : les deux nœuds complets sont partagés 30 s par
// instance au lieu d'être relus à chaque ouverture de la page.
const { publicCatalog, invalidatePublicCatalog } = require("../../server/publicCatalogCache");
const bulk = (db, path) => publicCatalog(db, path, async () => (await db.ref(path).once("value")).val() || {});
const { app } = require("../../server/grant");
const { setCors, parseBody } = require("../../server/http");
const { reportError } = require("../../server/log");
const { notifyUsers } = require("../../server/notify");
const { adminUids, shortName } = require("../../server/shopOwners");
const { likeNotification, commentNotification, commentReplyNotification } = require("../../lib/notifyTemplates");
const { rateLimit } = require("../../lib/rateLimit");
const { publicComments, authorName, toggleCommentLike, validCommentId } = require("../../server/publicAuthors");

const BAD_KEY = /[.#$\[\]\/\u0000-\u001F\u007F]/;
const validKey = (k) => { const s = String(k ?? ""); return s.length > 0 && s.length <= 768 && !BAD_KEY.test(s); };

export default async function handler(req, res) {
  setCors(req, res);
  if (req.method === "OPTIONS") return res.status(204).end();
  if (req.method !== "POST")    return res.status(405).json({ error: "Méthode non autorisée" });

  const { idToken, action, bookKey, keys, text, replyTo, commentId } = parseBody(req);

  let user;
  try { user = await verifyUser(idToken); }
  catch (e) { return res.status(e.statusCode || 401).json({ error: e.message }); }
  if (!rateLimit("book-social:" + user.uid, 120, 60000)) return res.status(429).json({ error: "Trop de requêtes. Réessayez dans une minute." });

  const db = app().database();
  try {
    // Compteurs pour une liste de livres (2 lectures max).
    if (action === "counts") {
      const list = Array.isArray(keys) ? keys.filter(validKey).slice(0, 400) : [];
      const [likes, comm] = await Promise.all([bulk(db, "book_likes"), bulk(db, "book_comments")]);
      const stats = {};
      for (const k of list) {
        const lk = likes[k] || {};
        stats[k] = {
          likes: Object.keys(lk).length,
          liked: !!lk[user.uid],
          comments: comm[k] ? Object.keys(comm[k]).length : 0
        };
      }
      return res.status(200).json({ stats });
    }

    if (!validKey(bookKey)) return res.status(400).json({ error: "Livre invalide." });

    if (action === "like") {
      const ref = db.ref("book_likes/" + bookKey + "/" + user.uid);
      const cur = (await ref.once("value")).val();
      if (cur) await ref.remove();
      else {
        await ref.set(true);
        await notifyAdmins(db, bookKey, user, likeNotification, {}, "book-like:" + bookKey + ":" + user.uid);
      }
      invalidatePublicCatalog(db, "book_likes");
      const all = (await db.ref("book_likes/" + bookKey).once("value")).val() || {};
      return res.status(200).json({ likes: Object.keys(all).length, liked: !cur });
    }

    if (action === "list") {
      const [likesSnap, commSnap] = await Promise.all([
        db.ref("book_likes/" + bookKey).once("value"),
        db.ref("book_comments/" + bookKey).orderByChild("at").once("value")
      ]);
      const lk = likesSnap.val() || {};
      const raw = [];
      commSnap.forEach((c) => { raw.push({ id: c.key, record: c.val() || {} }); });
      // Ordre chronologique (le plus récent en bas). Identité publique : nom
      // de profil et photo — les anciens noms tirés de l'e-mail sont ignorés
      // au profit du profil (server/publicAuthors.js).
      const comments = await publicComments(raw, { viewerUid: user.uid });
      return res.status(200).json({ likes: Object.keys(lk).length, liked: !!lk[user.uid], comments });
    }

    if (action === "comment-like") {
      if (!validCommentId(commentId)) return res.status(400).json({ error: "Commentaire invalide." });
      const r = await toggleCommentLike(db.ref("book_comments/" + bookKey + "/" + commentId), user.uid);
      if (!r) return res.status(404).json({ error: "Ce commentaire a été supprimé." });
      return res.status(200).json(r);
    }

    if (action === "comment") {
      const t = String(text || "").trim().slice(0, 500);
      if (!t) return res.status(400).json({ error: "Commentaire vide." });
      let quoted = null;
      if (replyTo != null && replyTo !== "") {
        if (!validCommentId(replyTo)) return res.status(400).json({ error: "Commentaire invalide." });
        quoted = (await db.ref("book_comments/" + bookKey + "/" + replyTo).once("value")).val();
        if (!quoted) return res.status(404).json({ error: "Le commentaire auquel vous répondez a été supprimé." });
      }
      // Anti-spam : cooldown de 15 s par utilisateur entre deux commentaires.
      const metaRef = db.ref("book_social_meta/" + user.uid + "/lastComment");
      const last = (await metaRef.once("value")).val() || 0;
      const now = Date.now();
      if (now - last < 15000) {
        return res.status(429).json({ error: "Patientez quelques secondes avant de commenter à nouveau." });
      }
      const name = authorName(user);
      const rec = { uid: user.uid, text: t, at: now, ...(user.picture ? { photo: user.picture } : {}),
        ...(name ? { name, nameSource: "profile" } : {}), ...(quoted ? { replyTo } : {}) };
      const pushed = await db.ref("book_comments/" + bookKey).push(rec);
      invalidatePublicCatalog(db, "book_comments");
      await notifyAdmins(db, bookKey, user, commentNotification, { preview: t }, "book-comment:" + bookKey + ":" + pushed.key);
      if (quoted && quoted.uid && quoted.uid !== user.uid) await notifyReply(db, bookKey, user, quoted.uid, t, pushed.key);
      await metaRef.set(now);
      const [comment] = await publicComments([{ id: pushed.key, record: rec }, ...(quoted ? [{ id: replyTo, record: quoted }] : [])], { viewerUid: user.uid });
      return res.status(200).json({ ok: true, comment });
    }

    return res.status(400).json({ error: "Action inconnue." });
  } catch (e) {
    if (!e.statusCode) await reportError("book-social", e, { action, uid: user.uid });
    return res.status(e.statusCode || 500).json({ error: e.message });
  }
};

// Prévient l'auteur du commentaire cité qu'on lui a répondu. Best-effort.
async function notifyReply(db, bookKey, user, uid, text, commentId) {
  try {
    const titre = (await db.ref("almaqtab/" + bookKey + "/titre").once("value")).val();
    const who = shortName(user);
    await notifyUsers(db, [uid], {
      ...commentReplyNotification({ who, itemLabel: titre ? `« ${String(titre).slice(0, 100)} »` : "un livre de la Bibliothèque", preview: text }),
      senderName: who, targetUrl: "/bibliotheque?item=" + encodeURIComponent(bookKey),
      meta: { bookKey, tagSuffix: "book-" + bookKey + "-reply" },
    }, { eventId: "book-comment-reply:" + bookKey + ":" + commentId });
  } catch (e) {
    await reportError("book-social:notify", e, { bookKey });
  }
}

// Prévient l'administration qu'un livre / manuscrit de la Bibliothèque a été
// aimé ou commenté. Best-effort : n'annule jamais l'action de l'utilisateur.
async function notifyAdmins(db, bookKey, user, template, extra, eventId) {
  try {
    const uids = (await adminUids(db)).filter((uid) => uid !== user.uid);
    if (!uids.length) return;
    const titre = (await db.ref("almaqtab/" + bookKey + "/titre").once("value")).val();
    const who = shortName(user);
    await notifyUsers(db, uids, {
      ...template({ who, itemLabel: titre ? `« ${String(titre).slice(0, 100)} »` : "un livre de la Bibliothèque", ...extra }),
      senderName: who, targetUrl: "/bibliotheque?item=" + encodeURIComponent(bookKey),
      meta: { bookKey, tagSuffix: "book-" + bookKey },
    }, { eventId });
  } catch (e) {
    await reportError("book-social:notify", e, { bookKey });
  }
}
