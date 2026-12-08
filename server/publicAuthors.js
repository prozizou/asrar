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
 * Commentaires bruts → forme publique { id, name, photo, text, at, stars? }.
 * `trustStoredName(record)` : le nom stocké est-il un vrai nom de profil ?
 * @param {{ id: string, record: any }[]} items
 * @param {{ trustStoredName?: (record: any) => boolean, withStars?: (record: any) => any }} [options]
 */
async function publicComments(items, options = {}) {
  const trust = options.trustStoredName || ((r) => r.nameSource === "profile");
  const needs = items.filter(({ record }) => !(trust(record) && cleanName(record.name))).map(({ record }) => record.uid);
  const profiles = needs.length ? await profilesByUid(needs) : new Map();
  return items.map(({ id, record }) => {
    const profile = profiles.get(record.uid);
    const name = (trust(record) && cleanName(record.name)) || (profile && profile.name) || FALLBACK_NAME;
    const photo = cleanPhoto(record.photo) || (profile && profile.photo) || "";
    const out = { id, name, photo, text: String(record.text || ""), at: Number(record.timestamp || record.at) || 0 };
    if (options.withStars) out.stars = options.withStars(record);
    return out;
  });
}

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

module.exports = { FALLBACK_NAME, cleanName, authorName, profilesByUid, publicComments, anonymousCommentCounts, _resetCache };
