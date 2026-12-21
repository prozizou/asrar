// server/asrarChat/invites.js — Liens d'invitation personnels et parrainages.
// Chaque membre qui peut inviter reçoit le lien du groupe suivi de son
// pseudonyme (« ?join=CODE&par=pseudo ») : chaque partage est compté, et
// chaque personne qui rejoint par ce lien est attribuée au membre qui l'a
// partagé (une seule fois par personne et par discussion : le premier
// parrain retenu le reste, même après un départ puis un retour).
//
// Qui peut inviter : les administrateurs ; dans une discussion publique, tout
// membre. Le code d'un groupe privé reste réservé aux administrateurs (c'est
// sa clé d'accès). Les administrateurs voient le classement complet ; chaque
// membre voit ses propres chiffres.
const { P, fail, key, read, getProfile, profilesByUid } = require("./core");
const { canModerate, normalizeHandle } = require("../../lib/asrarChat/logic");

const STATS = "ac_invites";       // {cid}/{uid}: { shares, firstSharedAt, lastSharedAt }
const JOINS = "ac_invite_joins";  // {cid}/{joinerUid}: { by, at }
const LIST_MAX = 500;

async function context(db, cid, uid) {
  key(cid, "Discussion");
  const [c, m] = await Promise.all([read(db, `${P.convs}/${cid}`), read(db, `${P.members}/${cid}/${uid}`)]);
  if (!c || c.removed) fail(404, "Discussion introuvable.");
  if (c.type === "dm") fail(403, "Discussion privée.");
  if (!m) fail(403, "Rejoignez d'abord cette discussion.");
  return { c, m };
}

function canInvite(c, m) {
  return !!m && c.type !== "dm" && !!c.inviteCode && (canModerate(m) || c.visibility === "public");
}

async function requireInviter(db, cid, uid) {
  const { c, m } = await context(db, cid, uid);
  if (!canInvite(c, m)) fail(403, "Seuls les administrateurs partagent le lien de ce groupe privé.");
  return { c, m };
}

/** Lien personnel du membre (code du groupe + pseudonyme), sans compter de partage. */
async function inviteLink(db, user, cid) {
  const { c } = await requireInviter(db, cid, user.uid);
  const profile = await getProfile(db, user.uid);
  return { c, inviteCode: c.inviteCode, ref: (profile && profile.handle) || "" };
}

/** Partage effectif (bouton Partager / Copier) : +1 au compteur du membre. */
async function shared(db, user, body) {
  const cid = body.cid;
  const { inviteCode, ref } = await inviteLink(db, user, cid);
  const now = Date.now();
  await db.ref(`${STATS}/${cid}/${user.uid}`).transaction((s) => ({
    shares: (Number(s && s.shares) || 0) + 1,
    firstSharedAt: (s && s.firstSharedAt) || now,
    lastSharedAt: now,
  }));
  return { inviteCode, ref };
}

/**
 * Attribue une arrivée au membre dont le lien a servi. Appelé par joinConv
 * après l'ajout du membre ; ne fait jamais échouer l'adhésion.
 */
async function creditReferral(db, cid, joinerUid, refHandle) {
  const handle = normalizeHandle(refHandle);
  if (!handle) return null;
  const refUid = await read(db, `${P.handles}/${handle}`);
  if (!refUid || refUid === joinerUid) return null;
  // Seul un membre qui a réellement partagé le lien de CETTE discussion compte.
  if (!(await read(db, `${STATS}/${cid}/${refUid}`))) return null;
  const tx = await db.ref(`${JOINS}/${cid}/${joinerUid}`).transaction((cur) => (cur ? undefined : { by: refUid, at: Date.now() }));
  if (!tx.committed) return null;
  await db.ref(`${P.members}/${cid}/${joinerUid}/invitedBy`).set(refUid);
  return refUid;
}

/** Statistiques : les siennes pour tout membre, le classement pour les administrateurs. */
async function stats(db, user, body) {
  const cid = body.cid;
  const { c, m } = await context(db, cid, user.uid);
  const [all, joins, members] = await Promise.all([
    read(db, `${STATS}/${cid}`), read(db, `${JOINS}/${cid}`), read(db, `${P.members}/${cid}`),
  ]);
  const sharesOf = all || {};
  const joinList = Object.entries(joins || {}).filter(([, j]) => j && j.by);
  const memberSet = members || {};
  const brought = (uid) => joinList.filter(([, j]) => j.by === uid);
  const summary = (uid) => {
    const people = brought(uid);
    return {
      shares: Number(sharesOf[uid] && sharesOf[uid].shares) || 0,
      lastSharedAt: Number(sharesOf[uid] && sharesOf[uid].lastSharedAt) || 0,
      joins: people.length,
      stillMembers: people.filter(([joiner]) => !!memberSet[joiner]).length,
    };
  };

  const out = { canInvite: canInvite(c, m), canSeeAll: canModerate(m), mine: summary(user.uid) };
  if (out.canInvite) {
    const profile = await getProfile(db, user.uid);
    out.inviteCode = c.inviteCode;
    out.ref = (profile && profile.handle) || "";
  }
  if (!canModerate(m)) return out;

  const sharers = [...new Set([...Object.keys(sharesOf), ...joinList.map(([, j]) => j.by)])].slice(0, LIST_MAX);
  const people = joinList.slice(0, LIST_MAX * 4);
  const profiles = await profilesByUid(db, [...sharers, ...people.map(([joiner]) => joiner)]);
  out.totalShares = sharers.reduce((n, uid) => n + summary(uid).shares, 0);
  out.totalJoins = joinList.length;
  out.list = sharers
    .filter((uid) => profiles[uid])
    .map((uid) => ({
      ...profiles[uid],
      ...summary(uid),
      member: !!memberSet[uid],
      people: brought(uid)
        .filter(([joiner]) => profiles[joiner])
        .map(([joiner, j]) => ({ ...profiles[joiner], at: Number(j.at) || 0, member: !!memberSet[joiner] }))
        .sort((a, b) => b.at - a.at),
    }))
    .sort((a, b) => b.joins - a.joins || b.shares - a.shares || b.lastSharedAt - a.lastSharedAt);
  return out;
}

module.exports = { shared, stats, creditReferral, canInvite };
