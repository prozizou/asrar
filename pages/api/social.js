// api/social.js (Vercel) — Likes & commentaires (secrets ET produits Marché),
// via HTTPS (Admin SDK), PAS via le SDK client Firebase Realtime Database.
//
// Avant : components/useProductSocial.js et useSecretRealtime.js ouvraient
// chacun un onValue() (écouteur RTDB temps réel) DIRECTEMENT depuis le
// navigateur — un WebSocket vers s-*.firebaseio.com. Même symptôme que
// /api/check-access (cf. son commentaire) : sur certains réseaux, ce canal
// reste bloqué en silence, sans jamais déclencher le callback — les likes et
// commentaires n'apparaissaient alors jamais, MEME quand le reste de la page
// (données produit, via /api/shop) s'affichait normalement (chemin HTTPS
// séparé, non affecté). D'où le passage de CE flux aussi par HTTPS.
//
// Contrepartie assumée : ce n'est plus du "temps réel" pur (un like/commentaire
// d'un AUTRE visiteur n'apparaît qu'au prochain "get", pas instantanément) —
// cohérent avec le reste de l'app, entièrement HTTPS/à la demande, plutôt que
// de garder un canal RTDB direct fragile pour ce seul gain.
//
// Body (JSON) : { idToken, cat, key, action, text?, stars? }
//   cat    → catégorie (id de catégorie de secret, ou "product"/"vendor"/
//            "formation" pour les avis — voir lib/reviews.js)
//   key    → clé du secret / produit / vendeur / formation
//   action → "get" (lit tout, nécessite cat+key) | "toggle-like" (cat+key) |
//            "comment" (cat+key+text, stars? 1-5 — un AVIS est un commentaire
//            qui porte `stars`, voir lib/reviews.js) | "market-popularity"
//            (bulk, tous produits — remplace l'ancien
//            get(ref(db,'ratings|comments/product')) direct de app/page.js) |
//            "vendor-likes" (bulk, tous vendeurs — likes ET commentaires/avis,
//            remplace get(ref(db,'ratings/vendor'))) | "formation-popularity"
//            (bulk, toutes formations — avis uniquement, pas de likes)
//
// Nœuds partagés (inchangés) : ratings/{cat}/{key}/{uid} (LIKES — malgré le
// nom, pas une note en étoiles), comments/{cat}/{key}/{id} (+ `stars`? 1-5
// pour un avis boutique/formation — voir lib/reviews.js).

const { verifyUser } = require("../../server/access");
// Lectures globales (toutes les fiches) partagées 30 s par instance : chaque
// ouverture du Marché relisait sinon tous les likes et avis de la base.
const { publicCatalog, invalidatePublicCatalog } = require("../../server/publicCatalogCache");
const bulk = (db, path) => publicCatalog(db, path, async () => (await db.ref(path).once("value")).val() || {});
const { app } = require("../../server/grant");
const { setCors, parseBody } = require("../../server/http");
const { rateLimit } = require("../../lib/rateLimit");
const { reportError } = require("../../server/log");
const { cleanStars } = require("../../lib/reviews");
const { publicComments, anonymousCommentCounts, authorName, toggleCommentLike, validCommentId } = require("../../server/publicAuthors");
const { SECRET_CATS } = require("../../server/sources");

// Catégories réellement utilisées par l'application : produits et boutiques
// du Marché, avis de formation, et les catégories de Secrets.
const SOCIAL_CATS = ["product", "vendor", "formation", ...SECRET_CATS];
const { notifyUsers } = require("../../server/notify");
const { findShopOwnerUids, productOwner, shortName } = require("../../server/shopOwners");
const { likeNotification, commentNotification, commentReplyNotification } = require("../../lib/notifyTemplates");

// Like + commentaire restent des actions ponctuelles (pas de boucle de
// rafraîchissement serveur ici) : une limite large, surtout là pour couper un
// compte compromis qui spammerait des commentaires.
const RATE_LIMIT = { max: 60, windowMs: 60_000 };

// Clé Firebase valide (les clés secret/produit/catégorie ne contiennent jamais . # $ / [ ]).
function safeKey(v) { return (v == null ? "" : String(v)).replace(/[.#$/[\]]/g, "").slice(0, 64); }
// Même bornage que la règle RTDB comments/*/*/*.validate (longueur 1-500) —
// répliqué ici car l'Admin SDK contourne les règles de sécurité.
function cleanComment(v) { return (v == null ? "" : String(v)).trim().slice(0, 500); }

export default async function handler(req, res) {
  setCors(req, res);
  if (req.method === "OPTIONS") return res.status(204).end();
  if (req.method !== "POST")    return res.status(405).json({ error: "Méthode non autorisée" });

  const body = parseBody(req);
  const { idToken, action } = body;
  const cat = safeKey(body.cat);
  const key = safeKey(body.key);

  let user;
  try { user = await verifyUser(idToken); }
  catch (e) { return res.status(e.statusCode || 401).json({ error: e.message }); }

  if (!rateLimit("social:" + user.uid, RATE_LIMIT.max, RATE_LIMIT.windowMs)) {
    return res.status(429).json({ error: "Trop de requêtes, réessaie dans un instant." });
  }

  const db = app().database();

  try {
    // — Lectures agrégées (page Marché : cartes produit + boutiques, avant
    // même l'ouverture d'un produit précis) — aucun cat/key requis. —
    if (action === "market-popularity") {
      const [likes, comments] = await Promise.all([bulk(db, "ratings/product"), bulk(db, "comments/product")]);
      return res.status(200).json({
        likes,
        // Nombre de commentaires seulement : jamais d'auteur (e-mail, uid).
        comments: anonymousCommentCounts(comments, cleanStars),
        // Les anciens compteurs étaient des clics WhatsApp, pas des ventes.
        orders: {},
      });
    }

    if (action === "vendor-likes") {
      const [vendorLikes, vendorComments] = await Promise.all([bulk(db, "ratings/vendor"), bulk(db, "comments/vendor")]);
      // vendorComments (avis, avec `stars`? — voir lib/reviews.js avgStars) :
      // champ AJOUTÉ, jamais retiré — compat ascendante avec les appelants
      // qui ne lisaient jusqu'ici que vendorLikes.
      return res.status(200).json({ vendorLikes, vendorComments: anonymousCommentCounts(vendorComments, cleanStars) });
    }

    if (action === "formation-popularity") {
      // Pas de likes pour les formations, seulement des avis (étoiles) —
      // voir lib/reviews.js avgStars.
      return res.status(200).json({ comments: anonymousCommentCounts(await bulk(db, "comments/formation"), cleanStars) });
    }

    // — Actions ciblées sur un secret/produit/vendeur précis —
    if (!cat || !key) return res.status(400).json({ error: "Catégorie/clé manquante." });
    // Liste fermée : sans elle, n'importe quel compte pouvait écrire likes et
    // commentaires sous ratings/<n'importe quoi>/… et comments/<n'importe quoi>/….
    if (!SOCIAL_CATS.includes(cat)) return res.status(400).json({ error: "Catégorie inconnue." });
    const likesRef = db.ref(`ratings/${cat}/${key}`);
    const commentsRef = db.ref(`comments/${cat}/${key}`);

    if (action === "get") {
      const [likesSnap, commentsSnap] = await Promise.all([
        likesRef.once("value"),
        commentsRef.once("value"),
      ]);
      const likes = likesSnap.val() || {};
      const raw = [];
      commentsSnap.forEach((child) => { raw.push({ id: child.key, record: child.val() || {} }); });
      // Identité publique : nom de profil et photo, jamais l'e-mail ni l'uid
      // (server/publicAuthors.js). `stars` : null si ce n'est pas un avis.
      const comments = (await publicComments(raw, { withStars: (c) => cleanStars(c.stars), viewerUid: user.uid }))
        .sort((a, b) => a.at - b.at); // chronologique (le plus récent en bas), quelle que soit la clé

      return res.status(200).json({
        liked: !!likes[user.uid],
        likeCount: Object.keys(likes).length,
        comments,
      });
    }

    if (action === "toggle-like") {
      const uidRef = likesRef.child(user.uid);
      const snap = await uidRef.once("value");
      if (snap.exists()) await uidRef.remove();
      // Valeur numérique arbitraire (1) : seule la PRÉSENCE de la clé compte
      // (existence testée partout ailleurs — jamais la valeur elle-même).
      else {
        await uidRef.set(1);
        // Un seul avis par (élément, utilisateur) : aimer / ne plus aimer /
        // aimer à nouveau ne renvoie pas la notification (eventId stable).
        await notifyOwner(db, cat, key, user, likeNotification, {}, `like:${cat}:${key}:${user.uid}`);
      }
      invalidatePublicCatalog(db, "ratings/" + cat);
      const likesSnap = await likesRef.once("value");
      const likes = likesSnap.val() || {};
      return res.status(200).json({ liked: !!likes[user.uid], likeCount: Object.keys(likes).length });
    }

    // « J'aime » sur un commentaire : comments/{cat}/{key}/{id}/likes/{uid}.
    if (action === "comment-like") {
      if (!validCommentId(body.commentId)) return res.status(400).json({ error: "Commentaire invalide." });
      const r = await toggleCommentLike(commentsRef.child(body.commentId), user.uid);
      if (!r) return res.status(404).json({ error: "Ce commentaire a été supprimé." });
      return res.status(200).json(r);
    }

    if (action === "comment") {
      const text = cleanComment(body.text);
      if (!text) return res.status(400).json({ error: "Commentaire vide." });
      // Réponse à un commentaire du même élément (`replyTo` = son id).
      let quoted = null;
      if (body.replyTo != null && body.replyTo !== "") {
        if (!validCommentId(body.replyTo)) return res.status(400).json({ error: "Commentaire invalide." });
        quoted = (await commentsRef.child(body.replyTo).once("value")).val();
        if (!quoted) return res.status(404).json({ error: "Le commentaire auquel vous répondez a été supprimé." });
      }
      // `stars` (1-5) : présent → cet commentaire est un AVIS (boutique/
      // formation), voir lib/reviews.js. Absent/invalide → commentaire
      // ordinaire, comme avant (Secrets, Marché produit).
      const stars = cleanStars(body.stars);
      const photo = user.picture || "";
      const name = authorName(user);
      // L'e-mail reste stocké pour la modération, jamais renvoyé.
      const record = { uid: user.uid, email: user.email || "", photo, text, timestamp: Date.now(),
        ...(name ? { name, nameSource: "profile" } : {}) };
      if (stars != null) record.stars = stars;
      if (quoted) record.replyTo = body.replyTo;
      const ref = await commentsRef.push(record);
      invalidatePublicCatalog(db, "comments/" + cat);
      await notifyOwner(db, cat, key, user, commentNotification, { preview: text, stars }, `comment:${cat}:${key}:${ref.key}`);
      if (quoted) await notifyReply(db, cat, key, user, quoted, text, ref.key);
      const items = [{ id: ref.key, record }, ...(quoted ? [{ id: body.replyTo, record: quoted }] : [])];
      const [comment] = await publicComments(items, { withStars: (c) => cleanStars(c.stars), viewerUid: user.uid });
      return res.status(200).json({ comment });
    }

    return res.status(400).json({ error: "Action inconnue." });
  } catch (e) {
    await reportError("social", e, { uid: user.uid, cat, key, action });
    return res.status(500).json({ error: e.message });
  }
};

// Prévient l'auteur du commentaire cité qu'on lui a répondu. Best-effort.
async function notifyReply(db, cat, key, user, quoted, text, commentId) {
  if (!quoted.uid || quoted.uid === user.uid) return;
  try {
    const isSecret = SECRET_CATS.includes(cat);
    const base = isSecret ? "/asrar" : "/marche";
    const who = shortName(user);
    await notifyUsers(db, [quoted.uid], {
      ...commentReplyNotification({ who, itemLabel: isSecret ? "un secret" : "", preview: text }),
      senderName: who, targetUrl: base + "?item=" + encodeURIComponent(key) + (isSecret ? "&cat=" + encodeURIComponent(cat) : ""),
      meta: { cat, key, tagSuffix: cat + "-" + key + "-reply" },
    }, { eventId: `comment-reply:${cat}:${key}:${commentId}` });
  } catch (e) {
    await reportError("social:notify", e, { cat, key });
  }
}

// Prévient la boutique qu'un de ses produits, ou la boutique elle-même, a été
// aimé ou commenté (centre de notifications, push, WhatsApp si activé).
// Best-effort : un échec n'annule jamais le like ou le commentaire.
async function notifyOwner(db, cat, key, user, template, extra, eventId) {
  if (cat !== "product" && cat !== "vendor") return;
  try {
    let uids = [], itemLabel = "", targetUrl = "";
    if (cat === "product") {
      const owner = await productOwner(db, key);
      if (!owner || !owner.uid) return;
      uids = [owner.uid];
      itemLabel = owner.name ? `votre produit « ${owner.name} »` : "votre produit";
      targetUrl = "/marche?item=" + encodeURIComponent(key);
    } else {
      uids = await findShopOwnerUids(db, key);
      itemLabel = "votre boutique";
      targetUrl = "/marche?shop=" + encodeURIComponent(key);
    }
    uids = uids.filter((uid) => uid && uid !== user.uid);
    if (!uids.length) return;
    const who = shortName(user);
    await notifyUsers(db, uids, {
      ...template({ who, itemLabel, ...extra }),
      senderName: who, targetUrl, meta: { cat, key, tagSuffix: cat + "-" + key },
    }, { eventId });
  } catch (e) {
    await reportError("social:notify", e, { cat, key });
  }
}
