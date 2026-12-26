// Identité PUBLIQUE des auteurs de commentaires (Secrets, Marché, avis,
// Bibliothèque) : nom de profil et photo seulement — jamais l'e-mail ni
// l'uid. Les anciens enregistrements (e-mail, ou nom tiré de l'e-mail) sont
// résolus par l'uid via le profil Firebase Auth ; à défaut, « Membre ».
const { app } = require("./grant");

const FALLBACK_NAME = "Membre";
const CACHE_MS = 10 * 60_000;
const cache = new Map(); // uid → { name, photo, at }

/** Nom affichable : jamais une adresse e-mail. */
function cleanName(v) {
  const s = String(v == null ? "" : v).replace(/\s+/g, " ").trim().slice(0, 60);
  return s && !s.includes("@") ? s : "";
}

function cleanPhoto(v) {
  const s = String(v == null ? "" : v);
  return /^https:\/\/[^\s"'<>]+$/.test(s) && s.length <= 600 ? s : "";
}

/** Nom de profil de l'utilisateur qui écrit (jeton vérifié). */
function authorName(user) {
  return cleanName(user && user.name);
}

/** Profils (nom, photo) de ces uids, par lots de 100, avec cache. */
async function profilesByUid(uids, now = Date.now()) {
  const out = new Map();
  const missing = [];
  for (const uid of new Set(uids.filter((u) => typeof u === "string" && u))) {
    const hit = cache.get(uid);
    if (hit && now - hit.at < CACHE_MS) out.set(uid, hit);
    else missing.push(uid);
  }
  for (let i = 0; i < missing.length; i += 100) {
    const batch = missing.slice(i, i + 100);
    try {
      const { users } = await app().auth().getUsers(batch.map((uid) => ({ uid })));
      for (const u of users) {
        const entry = { name: cleanName(u.displayName), photo: cleanPhoto(u.photoURL), at: now };
        cache.set(u.uid, entry);
        out.set(u.uid, entry);
      }
    } catch {
      /* profils indisponibles : repli « Membre » */
    }
  }
  return out;
}

/**
 * Commentaires bruts → forme publique { id, name, photo, text, at, stars?,
 * likes?, liked?, replyTo? }.
 * `trustStoredName(record)` : le nom stocké est-il un vrai nom de profil ?
 * `viewerUid` : ajoute « J'aime » (nombre, et si ce lecteur aime).
 * `replyTo` (id d'un commentaire de la même liste) devient la citation
 * { id, name, text } — ou { id, deleted } s'il a disparu. Jamais d'uid.
 * @param {{ id: string, record: any }[]} items
 * @param {{ trustStoredName?: (record: any) => boolean, withStars?: (record: any) => any, viewerUid?: string }} [options]
 */
async function publicComments(items, options = {}) {
  const trust = options.trustStoredName || ((r) => r.nameSource === "profile");
  const needs = items.filter(({ record }) => !(trust(record) && cleanName(record.name))).map(({ record }) => record.uid);
  const profiles = needs.length ? await profilesByUid(needs) : new Map();
  const out = items.map(({ id, record }) => {
    const profile = profiles.get(record.uid);
    const name = (trust(record) && cleanName(record.name)) || (profile && profile.name) || FALLBACK_NAME;
    const photo = cleanPhoto(record.photo) || (profile && profile.photo) || "";
    const out = { id, name, photo, text: String(record.text || ""), at: Number(record.timestamp || record.at) || 0 };
    if (options.withStars) out.stars = options.withStars(record);
    if (options.viewerUid) {
      const likes = record.likes && typeof record.likes === "object" ? record.likes : {};
      out.likes = Object.keys(likes).length;
      out.liked = !!likes[options.viewerUid];
    }
    return out;
  });
  const byId = new Map(out.map((c) => [c.id, c]));
  items.forEach(({ record }, i) => {
    const rid = record.replyTo;
    if (typeof rid !== "string" || !rid) return;
    const q = byId.get(rid);
    out[i].replyTo = q ? { id: rid, name: q.name, text: q.text.replace(/\s+/g, " ").slice(0, 120) } : { id: rid, deleted: true };
  });
  return out;
}

/**
 * « J'aime » sur un commentaire (bascule) : <commentRef>/likes/<uid> = horodatage.
 * @returns {Promise<{ likes: number, liked: boolean } | null>} null si le commentaire n'existe pas.
 */
async function toggleCommentLike(commentRef, uid) {
  const record = (await commentRef.once("value")).val();
  if (!record || typeof record !== "object") return null;
  const likes = { ...(record.likes && typeof record.likes === "object" ? record.likes : {}) };
  const liked = !likes[uid];
  if (liked) { await commentRef.child("likes/" + uid).set(Date.now()); likes[uid] = Date.now(); }
  else { await commentRef.child("likes/" + uid).remove(); delete likes[uid]; }
  return { likes: Object.keys(likes).length, liked };
}

/** Clé de commentaire valide (clé RTDB poussée). */
const validCommentId = (v) => typeof v === "string" && /^[A-Za-z0-9_-]{1,64}$/.test(v);

/**
 * Lecture groupée { key: { id: comment } } → seulement ce que les pages
 * publiques utilisent (nombre et étoiles), sans auteur.
 */
function anonymousCommentCounts(tree, cleanStars) {
  const out = {};
  for (const [key, list] of Object.entries(tree || {})) {
    if (!list || typeof list !== "object") continue;
    out[key] = {};
    for (const [id, c] of Object.entries(list)) {
      const stars = cleanStars(c && c.stars);
      out[key][id] = stars == null ? {} : { stars };
    }
  }
  return out;
}

function _resetCache() { cache.clear(); }

module.exports = { FALLBACK_NAME, cleanName, authorName, profilesByUid, publicComments, anonymousCommentCounts, toggleCommentLike, validCommentId, _resetCache };
