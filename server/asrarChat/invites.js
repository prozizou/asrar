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
//
// Récompense : toutes discussions confondues, chaque tranche de
// REWARD_EVERY personnes distinctes amenées offre REWARD_DAYS jours de
// Premium (palier PREMIUM_LEVEL), ajoutés à l'accès en cours. L'octroi est
// dédupliqué par numéro de tranche : une relance ne donne jamais deux fois.
const { P, fail, key, read, getProfile, profilesByUid } = require("./core");
const { canModerate, normalizeHandle, REFERRAL_REWARD_EVERY, REFERRAL_REWARD_DAYS } = require("../../lib/asrarChat/logic");
const { PREMIUM_LEVEL } = require("../../lib/plans");
const { NOTIF_TYPES } = require("../../lib/notifyTemplates");
const { notifyUsersNow } = require("../notify");
const { reportError } = require("../log");

const STATS = "ac_invites";       // {cid}/{uid}: { shares, firstSharedAt, lastSharedAt }
const JOINS = "ac_invite_joins";  // {cid}/{joinerUid}: { by, at }
const REFERRALS = "ac_referrals"; // {uid}: { emailKey, people: {joinerUid: at}, count, rewards, rewardedAt }
const LIST_MAX = 500;
const REWARD_EVERY = REFERRAL_REWARD_EVERY;
const REWARD_DAYS = REFERRAL_REWARD_DAYS;
const DAY_MS = 86_400_000;

// Même clé que server/access.js (purchased_user/{clé}).
const emailKey = (email) => String(email || "").replace(/\./g, ",");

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
  // Clé e-mail du parrain : sert à lui accorder sa récompense plus tard.
  if (user.email) await db.ref(`${REFERRALS}/${user.uid}/emailKey`).set(emailKey(user.email));
  await db.ref(`${STATS}/${cid}/${user.uid}`).transaction((s) => ({
    shares: (Number(s && s.shares) || 0) + 1,
    firstSharedAt: (s && s.firstSharedAt) || now,
    lastSharedAt: now,
  }));
  return { inviteCode, ref };
}

/**
 * Partage d'un message hors de l'application (WhatsApp, Facebook…) : le lien
 * qui l'accompagne mène à ASRAR PRO. Dans un groupe où le membre peut inviter,
 * c'est son lien d'invitation personnel (partage compté, arrivées attribuées) ;
 * sinon `invite` est nul et l'application joint son lien de parrainage général.
 * Les sondages et publications (parfois payantes) ne sortent pas ainsi.
 */
async function shareMessage(db, user, body) {
  const cid = key(body.cid, "Discussion");
  const mid = key(body.mid, "Message");
  const [c, m, msg] = await Promise.all([read(db, `${P.convs}/${cid}`), read(db, `${P.members}/${cid}/${user.uid}`), read(db, `${P.messages}/${cid}/${mid}`)]);
  if (!c || c.removed) fail(404, "Discussion introuvable.");
  if (!m) fail(403, "Rejoignez d'abord cette discussion.");
  if (!msg || msg.deleted) fail(404, "Message introuvable.");
  if (msg.poll || msg.postId) fail(400, "Ce message ne peut pas être partagé hors de l'application.");
  if (!canInvite(c, m)) return { invite: null };
  const { inviteCode, ref } = await shared(db, user, { cid });
  return { invite: { inviteCode, ref, title: c.title || "" } };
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
  await countPerson(db, refUid, joinerUid);
  return refUid;
}

/** Ajoute une personne distincte au total du parrain, puis récompense chaque tranche atteinte. */
async function countPerson(db, refUid, joinerUid) {
  const tx = await db.ref(`${REFERRALS}/${refUid}`).transaction((acc) => {
    const account = acc || {};
    if (account.people && account.people[joinerUid]) return undefined;
    return { ...account, people: { ...(account.people || {}), [joinerUid]: Date.now() }, count: (Number(account.count) || 0) + 1 };
  });
  if (!tx.committed) return;
  const account = tx.snapshot.val() || {};
  const due = Math.floor((Number(account.count) || 0) / REWARD_EVERY);
  for (let n = (Number(account.rewards) || 0) + 1; n <= due; n++) {
    try { await grantReward(db, refUid, account.emailKey, n); }
    catch (error) { reportError("asrar-chat-referral-reward", error); }
  }
}

/** Tranche n atteinte : 3 mois de Premium (dédupliqué par n). */
async function grantReward(db, uid, keyOfEmail, n) {
  if (!keyOfEmail) return false;
  const id = `ACREF-${uid}-${n}`;
  const grant = await db.ref(`purchased_user/${keyOfEmail}`).transaction((value) => {
    const purchase = value || {};
    if (purchase.chatReferralRewards && purchase.chatReferralRewards[n]) return undefined;
    if (purchase.expiresAt === "lifetime") return undefined;
    const now = Date.now();
    const base = Math.max(now,
      typeof purchase.expiresAt === "number" ? purchase.expiresAt : 0,
      Number(purchase.referralAccess && purchase.referralAccess.expiresAt) || 0);
    const expiresAt = base + REWARD_DAYS * DAY_MS;
    return {
      ...purchase,
      referralAccess: { token: id, plan: "sub_3m", level: PREMIUM_LEVEL, source: "asrar-chat-referral", uid, at: now, expiresAt },
      chatReferralRewards: { ...(purchase.chatReferralRewards || {}), [n]: { expiresAt, at: now } },
    };
  });
  if (!grant.committed) return false;
  const reward = grant.snapshot.val().chatReferralRewards[n];
  await Promise.all([
    db.ref(`purchases/${uid}/${id}`).set({ plan: "sub_3m", source: "asrar-chat-referral", people: n * REWARD_EVERY, at: reward.at, expiresAt: reward.expiresAt }),
    db.ref(`${REFERRALS}/${uid}`).transaction((acc) => (acc ? { ...acc, rewards: Math.max(Number(acc.rewards) || 0, n), rewardedAt: reward.at } : acc)),
  ]);
  await notifyUsersNow(db, [uid], {
    type: NOTIF_TYPES.ASRAR_CHAT,
    title: "🎁 3 mois de Premium offerts !",
    body: `Vos liens d'invitation ont amené ${n * REWARD_EVERY} personnes dans les groupes. Merci ! Votre Premium est actif.`,
    targetUrl: "/asrar-chat",
  }, { eventId: id }).catch((error) => reportError("asrar-chat-referral-notify", error));
  return true;
}

/** Progression vers la prochaine récompense. */
async function rewardProgress(db, uid) {
  const account = (await read(db, `${REFERRALS}/${uid}`)) || {};
  const count = Number(account.count) || 0;
  return {
    every: REWARD_EVERY, days: REWARD_DAYS, people: count,
    rewards: Number(account.rewards) || 0,
    toNext: REWARD_EVERY - (count % REWARD_EVERY),
  };
}

/**
 * Groupes dont le compte peut partager le lien (bandeau « Premium offert ») :
 * son pseudonyme de parrain, sa progression et, pour chaque groupe, le code
 * d'invitation. Code d'un groupe privé : administrateurs seulement (canInvite).
 */
async function mine(db, user) {
  const cids = Object.entries((await read(db, `${P.userConvs}/${user.uid}`)) || {})
    .sort(([, a], [, b]) => (Number(b) || 0) - (Number(a) || 0)).map(([cid]) => cid).slice(0, 200);
  const [profile, reward, rows] = await Promise.all([
    getProfile(db, user.uid),
    rewardProgress(db, user.uid),
    Promise.all(cids.map(async (cid) => {
      const [c, m] = await Promise.all([read(db, `${P.convs}/${cid}`), read(db, `${P.members}/${cid}/${user.uid}`)]);
      return c && !c.removed && canInvite(c, m) ? {
        id: cid, type: c.type, title: c.title || "", photo: c.photo || "", visibility: c.visibility || "private",
        membersCount: Number(c.membersCount) || 0, inviteCode: c.inviteCode,
      } : null;
    })),
  ]);
  const groups = rows.filter(Boolean).slice(0, 50)
    // Les plus grands groupes d'abord : le lien le plus attrayant à partager.
    .sort((a, b) => b.membersCount - a.membersCount);
  return { ref: (profile && profile.handle) || "", reward, groups };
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

  const out = { canInvite: canInvite(c, m), canSeeAll: canModerate(m), mine: summary(user.uid), reward: await rewardProgress(db, user.uid) };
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

module.exports = { shared, shareMessage, stats, mine, creditReferral, canInvite, REWARD_EVERY, REWARD_DAYS };
