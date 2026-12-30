// server/asrarChat/chat.js — Discussions Asrar-chat : privées (dm), groupes
// et chaînes (seuls propriétaire/admins publient), publics ou privés.
//
// Messages : ac_messages/{cid}/{mid} = { uid, at, text?, asset?, replyTo?,
// forwarded?, editedAt?, deleted?, reactions?, postId?, poll?, sticker?,
// comments?, mentions? }. Mentions (groupes) : { pseudo: uid } des membres
// cités par « @pseudo » ; ils sont notifiés même en sourdine. Sondage : { q, opts, multi, endsAt } (votes dans
// ac_poll_votes) ; commentaires (discussion parallèle) dans ac_threads. Les pièces jointes
// sont privées (dossier ac/{uid}/private) et servies par lien signé
// temporaire, uniquement à qui peut lire la discussion.
const crypto = require("crypto");
const { isValidKey } = require("../http");
const {
  P, fail, key, read, signal, inboxSignal, audit, getProfile, requireProfile, assertNotSuspended,
  isBlocked, publicProfile, profilesByUid,
} = require("./core");
const { deliver, publicUrl } = require("./media");
const { notifyUsersNow } = require("../notify");
const { afterResponse } = require("../notificationScheduler");
const { reportError } = require("../log");
const {
  normalizeConvInput, CONV_ERRORS, dmId, canPost, canModerate, cleanParagraph, cleanLine, normalizeAsset,
  MESSAGE_MAX, REACTIONS, GROUP_MEMBERS_MAX, assetKind, normalizeHandle,
  isOnline, normalizePoll, POLL_ERRORS, normalizeVote, pollResults, stickerById, COMMENT_MAX, mentionHandles,
} = require("../../lib/asrarChat/logic");
const { NOTIF_TYPES } = require("../../lib/notifyTemplates");

const PAGE = 40;
const PRESENCE_EVERY_MS = 60_000;

const newInviteCode = () => crypto.randomBytes(9).toString("base64url");

async function conv(db, cid) {
  key(cid, "Discussion");
  const c = await read(db, P.convs + "/" + cid);
  if (!c || c.removed) fail(404, "Discussion introuvable.");
  return c;
}
async function membership(db, cid, uid) {
  return read(db, `${P.members}/${cid}/${uid}`);
}
async function requireMember(db, cid, uid) {
  const [c, m] = await Promise.all([conv(db, cid), membership(db, cid, uid)]);
  if (!m) fail(403, "Rejoignez d'abord cette discussion.");
  return { c, m };
}
// Lecture : membres, ou n'importe quel compte pour un groupe/chaîne PUBLIC.
async function requireReader(db, cid, uid) {
  const [c, m] = await Promise.all([conv(db, cid), membership(db, cid, uid)]);
  if (!m && !(c.visibility === "public" && c.type !== "dm")) fail(403, "Discussion privée.");
  return { c, m };
}

async function touchPresence(db, uid) {
  const at = Number(await read(db, "ac_presence/" + uid)) || 0;
  if (Date.now() - at > PRESENCE_EVERY_MS) await db.ref("ac_presence/" + uid).set(Date.now()).catch(() => {});
}

const ONLINE_SCAN = 1000;

/** Membres en ligne d'une discussion : nombre, et uids (au plus ONLINE_SCAN membres lus). */
async function onlineMembers(db, cid) {
  const members = Object.keys((await read(db, `${P.members}/${cid}`)) || {}).slice(0, ONLINE_SCAN);
  const now = Date.now();
  const seen = await Promise.all(members.map((uid) => read(db, "ac_presence/" + uid).then((at) => [uid, Number(at) || 0])));
  return seen.filter(([, at]) => isOnline(at, now)).map(([uid]) => uid);
}

function convSummary(cid, c, m, extra = {}) {
  return {
    id: cid, type: c.type, title: c.title || "", about: c.about || "", photo: c.photo || "",
    visibility: c.visibility || "private", membersCount: Number(c.membersCount) || 0,
    lastAt: Number(c.lastAt) || Number(c.createdAt) || 0, lastPreview: c.lastPreview || "",
    role: m ? m.role : null, muted: !!(m && m.muted), ...extra,
  };
}

async function unreadCount(db, cid, m) {
  if (!m) return 0;
  let q = db.ref(P.messages + "/" + cid).orderByKey();
  if (m.lastReadMid) q = q.startAfter(m.lastReadMid);
  const snap = await q.limitToLast(100).once("value");
  let n = 0;
  snap.forEach((child) => { const v = child.val(); if (v && v.uid !== m.uid && !v.deleted) n++; });
  return n;
}

// Liste des discussions : membres en ligne de chaque groupe (comptés si le
// groupe a au plus LIST_ONLINE_MAX membres, et au plus LIST_PRESENCE_BUDGET
// présences lues par appel ; une même personne n'est lue qu'une fois).
const LIST_ONLINE_MAX = 500;
const LIST_PRESENCE_BUDGET = 2000;

function presenceReader(db) {
  const memo = new Map();
  let budget = LIST_PRESENCE_BUDGET;
  return {
    /** Dernière présence (ms) ; null si le budget est épuisé. */
    seen(uid) {
      if (!memo.has(uid)) {
        if (budget <= 0) return Promise.resolve(null);
        budget--;
        memo.set(uid, read(db, "ac_presence/" + uid).then((at) => Number(at) || 0).catch(() => 0));
      }
      return memo.get(uid);
    },
    left: () => budget,
  };
}

/** Autres membres en ligne d'un groupe (null : non compté). */
async function groupOnline(db, presence, cid, c, selfUid) {
  if (c.type !== "group" || (Number(c.membersCount) || 0) > LIST_ONLINE_MAX) return null;
  const uids = Object.keys((await read(db, `${P.members}/${cid}`)) || {}).filter((u) => u !== selfUid).slice(0, LIST_ONLINE_MAX);
  if (uids.length > presence.left()) return null;
  const now = Date.now();
  const seen = await Promise.all(uids.map((u) => presence.seen(u)));
  return seen.filter((at) => at && isOnline(at, now)).length;
}

// ── Liste et ouverture ─────────────────────────────────────────────────────
async function listConvs(db, user) {
  // Lectures indépendantes en parallèle : chaque aller-retour RTDB coûte ~100 ms+.
  const [, indexVal, blockedVal] = await Promise.all([
    touchPresence(db, user.uid),
    read(db, `${P.userConvs}/${user.uid}`),
    read(db, `${P.blocks}/${user.uid}`),
  ]);
  const index = indexVal || {};
  const blocked = blockedVal || {};
  const presence = presenceReader(db);
  const rows = await Promise.all(Object.keys(index).filter(isValidKey).map(async (cid) => {
    const [c, m] = await Promise.all([read(db, P.convs + "/" + cid), membership(db, cid, user.uid)]);
    if (!c || c.removed || !m) return null;
    const other = c.type === "dm" ? (c.dmUids || []).find((u) => u !== user.uid) : null;
    const [unread, profile, seenAt, blockedMe, online] = await Promise.all([
      unreadCount(db, cid, { ...m, uid: user.uid }),
      other ? getProfile(db, other) : null,
      other ? presence.seen(other) : null,
      other ? isBlocked(db, other, user.uid) : false,
      other ? null : groupOnline(db, presence, cid, c, user.uid),
    ]);
    const extra = { unread };
    if (online != null) extra.online = online;
    if (c.type === "dm") {
      const p = other ? publicProfile(other, profile) : null;
      if (!p) return null;
      // Présence cachée à qui a été bloqué (comme dans la discussion).
      extra.peer = { ...p, lastSeenAt: blockedMe ? 0 : Number(seenAt) || 0 };
      extra.blocked = !!blocked[other];
      return convSummary(cid, { ...c, title: p.displayName, photo: p.photo }, m, extra);
    }
    return convSummary(cid, c, m, extra);
  }));
  const convs = rows.filter(Boolean).sort((a, b) => b.lastAt - a.lastAt);
  return { convs };
}

async function openDm(db, user, body) {
  const me = await requireProfile(db, user);
  await assertNotSuspended(db, user.uid);
  let other = body.uid;
  if (!other && body.handle) {
    const handle = normalizeHandle(body.handle);
    other = handle ? await read(db, P.handles + "/" + handle) : null;
  }
  key(other, "Profil");
  if (other === user.uid) fail(400, "Vous ne pouvez pas discuter avec vous-même.");
  const peer = await getProfile(db, other);
  if (!peer || !peer.handle) fail(404, "Profil introuvable.");
  if (await isBlocked(db, other, user.uid)) fail(403, "Ce compte n'accepte pas vos messages.");
  const cid = dmId(user.uid, other);
  const existing = await read(db, P.convs + "/" + cid);
  if (!existing) {
    const now = Date.now();
    await db.ref().update({
      [`${P.convs}/${cid}`]: { type: "dm", dmUids: [user.uid, other].sort(), visibility: "private", ownerUid: user.uid, createdAt: now, lastAt: now, membersCount: 2, title: "" },
      [`${P.members}/${cid}/${user.uid}`]: { role: "member", joinedAt: now, lastReadAt: now },
      [`${P.members}/${cid}/${other}`]: { role: "member", joinedAt: now, lastReadAt: now },
      [`${P.userConvs}/${user.uid}/${cid}`]: now,
      [`${P.userConvs}/${other}/${cid}`]: now,
    });
  } else {
    // Une discussion quittée réapparaît pour les deux à l'ouverture.
    const now = Date.now();
    const updates = {};
    for (const uid of [user.uid, other]) {
      if (!(await membership(db, cid, uid))) updates[`${P.members}/${cid}/${uid}`] = { role: "member", joinedAt: now, lastReadAt: now };
      updates[`${P.userConvs}/${uid}/${cid}`] = now;
    }
    await db.ref().update(updates);
  }
  void me;
  return { id: cid };
}

async function createConv(db, user, body) {
  await requireProfile(db, user);
  await assertNotSuspended(db, user.uid);
  const norm = normalizeConvInput(body);
  if (norm.error) fail(400, CONV_ERRORS[norm.error]);
  const owned = Object.keys((await read(db, `${P.userConvs}/${user.uid}`)) || {}).length;
  if (owned > 500) fail(400, "Trop de discussions. Quittez-en avant d'en créer une nouvelle.");
  const ref = db.ref(P.convs).push();
  const now = Date.now();
  const value = { ...norm.value, ownerUid: user.uid, createdAt: now, lastAt: now, membersCount: 1, inviteCode: newInviteCode(),
    ...(body.approval === true && norm.value.visibility === "private" ? { approval: true } : {}) };
  if (body.photo) {
    const asset = normalizeAsset(body.photo, user.uid, "public");
    if (!asset || asset.rt !== "image") fail(400, "Photo invalide.");
    value.photo = publicUrl(asset, "c_fill,w_256,h_256,q_auto,f_auto");
  }
  await db.ref().update({
    [`${P.convs}/${ref.key}`]: value,
    [`${P.members}/${ref.key}/${user.uid}`]: { role: "owner", joinedAt: now, lastReadAt: now },
    [`${P.userConvs}/${user.uid}/${ref.key}`]: now,
  });
  await audit(db, user.uid, "conv.create", { cid: ref.key, type: value.type, visibility: value.visibility });
  return { id: ref.key };
}

async function getConv(db, user, body) {
  const cid = key(body.cid, "Discussion");
  const { c, m } = await requireReader(db, cid, user.uid);
  const out = convSummary(cid, c, m);
  if (c.type === "dm") {
    const other = (c.dmUids || []).find((u) => u !== user.uid);
    const p = publicProfile(other, await getProfile(db, other));
    out.title = p ? p.displayName : "";
    out.photo = p ? p.photo : "";
    out.peer = p ? { ...p, lastSeenAt: Number(await read(db, "ac_presence/" + other)) || 0 } : null;
    out.blocked = !!(await read(db, `${P.blocks}/${user.uid}/${other}`));
    out.blockedMe = !!(await read(db, `${P.blocks}/${other}/${user.uid}`));
  }
  out.canPost = canPost(c, m);
  out.canModerate = canModerate(m);
  if (canModerate(m) && c.type !== "dm") {
    out.inviteCode = c.inviteCode || "";
    out.approval = !!c.approval;
    out.pendingRequests = Object.keys((await read(db, `${P.joinRequests}/${cid}`)) || {}).length;
  }
  const owner = c.ownerUid ? publicProfile(c.ownerUid, await getProfile(db, c.ownerUid)) : null;
  if (owner && c.type !== "dm") out.owner = owner;
  return { conv: out };
}

async function joinConv(db, user, body) {
  await requireProfile(db, user);
  await assertNotSuspended(db, user.uid);
  let cid = body.cid;
  if (!cid && body.inviteCode) {
    const code = String(body.inviteCode).replace(/[^A-Za-z0-9_-]/g, "").slice(0, 32);
    if (code.length < 8) fail(400, "Lien d'invitation invalide.");
    const snap = await db.ref(P.convs).orderByChild("inviteCode").equalTo(code).limitToFirst(1).once("value");
    snap.forEach((child) => { cid = child.key; });
    if (!cid) fail(404, "Lien d'invitation expiré ou invalide.");
  }
  const c = await conv(db, key(cid, "Discussion"));
  if (c.type === "dm") fail(403, "Discussion privée.");
  if (c.visibility !== "public" && !(body.inviteCode && body.inviteCode === c.inviteCode)) fail(403, "Cette discussion est privée : il faut un lien d'invitation.");
  if (await read(db, `ac_bans/${cid}/${user.uid}`)) fail(403, "Vous avez été retiré de cette discussion.");
  if (await membership(db, cid, user.uid)) return { id: cid };
  // Groupe privé avec approbation : le lien ne fait qu'envoyer une demande,
  // qu'un administrateur accepte ou refuse (conv.requests / conv.decide).
  if (c.visibility !== "public" && c.approval) {
    const reqRef = db.ref(`${P.joinRequests}/${cid}/${user.uid}`);
    if (await read(db, `${P.joinRequests}/${cid}/${user.uid}`)) return { id: cid, pending: true };
    const ref = typeof body.ref === "string" ? body.ref.replace(/[^A-Za-z0-9_.-]/g, "").slice(0, 40) : "";
    await reqRef.set({ at: Date.now(), ...(ref ? { ref } : {}) });
    await notifyModerators(db, cid, c, user.uid);
    return { id: cid, pending: true };
  }
  await addMember(db, cid, c, user.uid, body.ref);
  return { id: cid };
}

// Ajoute un membre (adhésion directe ou demande approuvée).
async function addMember(db, cid, c, uid, refHandle) {
  const now = Date.now();
  const tx = await db.ref(`${P.convs}/${cid}/membersCount`).transaction((n) => {
    const count = Number(n) || 0;
    if (c.type === "group" && count >= GROUP_MEMBERS_MAX) return undefined;
    return count + 1;
  });
  if (!tx.committed) fail(409, "Ce groupe est complet.");
  await db.ref().update({
    [`${P.members}/${cid}/${uid}`]: { role: "member", joinedAt: now, lastReadAt: now },
    [`${P.userConvs}/${uid}/${cid}`]: now,
  });
  // Parrainage : arrivée attribuée au membre dont le lien personnel a servi.
  if (refHandle) {
    try { await require("./invites").creditReferral(db, cid, uid, refHandle); }
    catch (error) { reportError("asrar-chat-referral", error); }
  }
}

// Administrateurs prévenus d'une nouvelle demande d'adhésion.
async function notifyModerators(db, cid, c, requesterUid) {
  const members = (await read(db, `${P.members}/${cid}`)) || {};
  const uids = Object.entries(members).filter(([, mm]) => mm && canModerate(mm) && !mm.muted).map(([uid]) => uid).slice(0, 50);
  if (!uids.length) return;
  const p = publicProfile(requesterUid, await getProfile(db, requesterUid));
  const name = (p && p.displayName) || "Quelqu'un";
  await afterResponse(notifyUsersNow(db, uids, {
    type: NOTIF_TYPES.ASRAR_CHAT,
    title: `${name} demande à rejoindre « ${c.title || "votre groupe"} »`,
    body: "Ouvrez le groupe pour accepter ou refuser la demande.",
    senderName: name,
    targetUrl: "/asrar-chat?c=" + cid,
    meta: { tagSuffix: cid + "-req" },
  }, { eventId: `ac-join-request:${cid}:${requesterUid}:${Date.now()}` }).catch((error) => reportError("asrar-chat-notify", error)));
}

// Demandes d'adhésion en attente (administrateurs).
async function listJoinRequests(db, user, body) {
  const cid = key(body.cid, "Discussion");
  const { c, m } = await requireMember(db, cid, user.uid);
  if (c.type === "dm" || !canModerate(m)) fail(403, "Réservé aux administrateurs de la discussion.");
  const reqs = Object.entries((await read(db, `${P.joinRequests}/${cid}`)) || {}).slice(0, 500);
  const profiles = await profilesByUid(db, reqs.map(([uid]) => uid));
  return {
    requests: reqs.filter(([uid]) => profiles[uid]).map(([uid, r]) => ({ ...profiles[uid], at: Number(r && r.at) || 0 }))
      .sort((a, b) => a.at - b.at),
  };
}

// Accepter (approve: true) ou refuser une demande d'adhésion.
async function decideJoinRequest(db, user, body) {
  const cid = key(body.cid, "Discussion");
  const target = key(body.uid, "Membre");
  const { c, m } = await requireMember(db, cid, user.uid);
  if (c.type === "dm" || !canModerate(m)) fail(403, "Réservé aux administrateurs de la discussion.");
  const request = await read(db, `${P.joinRequests}/${cid}/${target}`);
  if (!request) fail(404, "Cette demande n'existe plus.");
  if (body.approve === true) {
    if (await read(db, `ac_bans/${cid}/${target}`)) fail(403, "Ce compte a été retiré de la discussion.");
    if (!(await membership(db, cid, target))) await addMember(db, cid, c, target, request.ref);
    await db.ref(`${P.joinRequests}/${cid}/${target}`).remove();
    await signal(db, cid);
    await afterResponse(notifyUsersNow(db, [target], {
      type: NOTIF_TYPES.ASRAR_CHAT,
      title: `Demande acceptée : « ${c.title || "groupe"} »`,
      body: "Vous faites maintenant partie du groupe.",
      targetUrl: "/asrar-chat?c=" + cid,
      meta: { tagSuffix: cid + "-req" },
    }, { eventId: `ac-join-approved:${cid}:${target}` }).catch((error) => reportError("asrar-chat-notify", error)));
    await audit(db, user.uid, "conv.request.approve", { cid, uid: target });
    return { ok: true, approved: true };
  }
  await db.ref(`${P.joinRequests}/${cid}/${target}`).remove();
  await audit(db, user.uid, "conv.request.reject", { cid, uid: target });
  return { ok: true, approved: false };
}

async function leaveConv(db, user, body) {
  const cid = key(body.cid, "Discussion");
  const { c, m } = await requireMember(db, cid, user.uid);
  const updates = { [`${P.members}/${cid}/${user.uid}`]: null, [`${P.userConvs}/${user.uid}/${cid}`]: null };
  if (c.type !== "dm") {
    if (m.role === "owner") {
      // Succession : le plus ancien admin, sinon le plus ancien membre.
      const all = Object.entries((await read(db, `${P.members}/${cid}`)) || {}).filter(([uid]) => uid !== user.uid);
      all.sort(([, a], [, b]) => (a.role === "admin" ? 0 : 1) - (b.role === "admin" ? 0 : 1) || (a.joinedAt || 0) - (b.joinedAt || 0));
      if (all.length) {
        updates[`${P.members}/${cid}/${all[0][0]}/role`] = "owner";
        updates[`${P.convs}/${cid}/ownerUid`] = all[0][0];
      } else updates[`${P.convs}/${cid}/removed`] = true;
    }
    await db.ref(`${P.convs}/${cid}/membersCount`).transaction((n) => Math.max(0, (Number(n) || 1) - 1));
  }
  await db.ref().update(updates);
  return { ok: true };
}

async function updateConv(db, user, body) {
  const cid = key(body.cid, "Discussion");
  const { c, m } = await requireMember(db, cid, user.uid);
  if (c.type === "dm" || !canModerate(m)) fail(403, "Réservé aux administrateurs de la discussion.");
  const norm = normalizeConvInput({ ...body, type: c.type });
  if (norm.error) fail(400, CONV_ERRORS[norm.error]);
  const update = { title: norm.value.title, about: norm.value.about, visibility: norm.value.visibility };
  if (body.photo) {
    // Photo du groupe / de la chaîne : réservée au propriétaire (créateur).
    if (m.role !== "owner") fail(403, "Seul le propriétaire peut changer la photo.");
    const asset = normalizeAsset(body.photo, user.uid, "public");
    if (!asset || asset.rt !== "image") fail(400, "Photo invalide.");
    update.photo = publicUrl(asset, "c_fill,w_256,h_256,q_auto,f_auto");
  }
  if (body.resetInvite === true) update.inviteCode = newInviteCode();
  // Approbation des nouveaux membres (s'applique quand la discussion est privée).
  if (typeof body.approval === "boolean") update.approval = body.approval;
  await db.ref(P.convs + "/" + cid).update(update);
  await signal(db, cid);
  return { ok: true };
}

async function listMembers(db, user, body) {
  const cid = key(body.cid, "Discussion");
  const { c, m } = await requireMember(db, cid, user.uid);
  // Abonnés d'une chaîne : visibles des seuls administrateurs.
  if (c.type === "channel" && !canModerate(m)) fail(403, "Liste réservée aux administrateurs de la chaîne.");
  const members = (await read(db, `${P.members}/${cid}`)) || {};
  const uids = Object.keys(members).slice(0, 500);
  const profiles = await profilesByUid(db, uids);
  const now = Date.now();
  const seen = Object.fromEntries(await Promise.all(uids.map((uid) => read(db, "ac_presence/" + uid).then((at) => [uid, Number(at) || 0]))));
  return {
    members: uids.filter((uid) => profiles[uid]).map((uid) => ({ ...profiles[uid], role: members[uid].role, joinedAt: members[uid].joinedAt || 0, online: isOnline(seen[uid], now), lastSeenAt: seen[uid] || 0 }))
      .sort((a, b) => ["owner", "admin", "member"].indexOf(a.role) - ["owner", "admin", "member"].indexOf(b.role) || a.joinedAt - b.joinedAt),
  };
}

async function setMemberRole(db, user, body) {
  const cid = key(body.cid, "Discussion");
  const target = key(body.uid, "Membre");
  const { c, m } = await requireMember(db, cid, user.uid);
  if (c.type === "dm" || m.role !== "owner") fail(403, "Réservé au propriétaire.");
  if (target === user.uid) fail(400, "Action impossible sur vous-même.");
  if (!(await membership(db, cid, target))) fail(404, "Membre introuvable.");
  const role = body.role === "admin" ? "admin" : "member";
  await db.ref(`${P.members}/${cid}/${target}/role`).set(role);
  return { ok: true };
}

async function removeMember(db, user, body) {
  const cid = key(body.cid, "Discussion");
  const target = key(body.uid, "Membre");
  const { c, m } = await requireMember(db, cid, user.uid);
  if (c.type === "dm" || !canModerate(m)) fail(403, "Réservé aux administrateurs.");
  const t = await membership(db, cid, target);
  if (!t) fail(404, "Membre introuvable.");
  if (t.role === "owner" || (t.role === "admin" && m.role !== "owner")) fail(403, "Vous ne pouvez pas retirer ce membre.");
  await db.ref().update({
    [`${P.members}/${cid}/${target}`]: null,
    [`${P.userConvs}/${target}/${cid}`]: null,
    [`ac_bans/${cid}/${target}`]: body.ban === true ? Date.now() : null,
  });
  await db.ref(`${P.convs}/${cid}/membersCount`).transaction((n) => Math.max(0, (Number(n) || 1) - 1));
  await audit(db, user.uid, "conv.removeMember", { cid, target, ban: body.ban === true });
  return { ok: true };
}

async function setMuted(db, user, body) {
  const cid = key(body.cid, "Discussion");
  await requireMember(db, cid, user.uid);
  await db.ref(`${P.members}/${cid}/${user.uid}/muted`).set(body.muted === true ? true : null);
  return { ok: true };
}

// ── Messages ───────────────────────────────────────────────────────────────
function preview(msg) {
  if (msg.postId) return "Publication";
  if (msg.poll) return "📊 " + cleanLine(msg.poll.q, 70);
  if (msg.sticker) { const st = stickerById(msg.sticker); return st ? "Sticker " + (st.emoji || st.fr) : "Sticker"; }
  if (msg.text) return cleanLine(msg.text, 80);
  const kind = assetKind(msg.asset);
  return { image: "Photo", video: "Vidéo", audio: "Message vocal", document: "Document" }[kind] || "Message";
}

const replyKind = (parent) => (parent.postId ? "post" : parent.poll ? "poll" : parent.sticker ? "sticker" : assetKind(parent.asset));

async function messageOut(db, cid, id, v, viewerUid, postCard) {
  const base = { id, uid: v.uid || "", at: v.at || 0 };
  if (v.deleted) return { ...base, deleted: true };
  const out = { ...base, text: v.text || "" };
  if (v.asset) out.media = deliver(v.asset);
  if (v.sticker && stickerById(v.sticker)) out.sticker = v.sticker;
  if (v.poll) out.poll = pollResults(v.poll, await read(db, `${P.pollVotes}/${cid}/${id}`), viewerUid, Date.now());
  if (Number(v.comments) > 0) out.comments = Number(v.comments);
  if (v.forwarded) out.forwarded = true;
  if (v.editedAt) out.editedAt = v.editedAt;
  if (v.reactions) out.reactions = v.reactions;
  if (v.mentions) out.mentions = v.mentions;
  if (v.replyTo) {
    const parent = await read(db, `${P.messages}/${cid}/${v.replyTo}`);
    out.reply = parent && !parent.deleted
      ? { id: v.replyTo, uid: parent.uid, text: cleanLine(parent.text || (parent.poll ? parent.poll.q : ""), 140), kind: replyKind(parent),
        ...(parent.asset?.duration ? { duration: Math.round(Number(parent.asset.duration)) || 0 } : {}) }
      : { id: v.replyTo, deleted: true };
  }
  if (v.postId) out.post = await postCard(db, v.postId, viewerUid);
  return out;
}

async function listMessages(db, user, body, postCard) {
  const cid = key(body.cid, "Discussion");
  const { c, m } = await requireReader(db, cid, user.uid);
  let q = db.ref(P.messages + "/" + cid).orderByKey();
  if (body.before && isValidKey(body.before)) q = q.endBefore(body.before);
  // Discussion ouverte (sondée régulièrement) : l'utilisateur est en ligne.
  // Présence, page de messages et blocages lus en parallèle.
  const [, snap, blockedVal] = await Promise.all([
    touchPresence(db, user.uid),
    q.limitToLast(PAGE).once("value"),
    read(db, `${P.blocks}/${user.uid}`),
  ]);
  const raw = [];
  snap.forEach((child) => { raw.push([child.key, child.val()]); });
  const blocked = blockedVal || {};
  const visible = raw.filter(([, v]) => v && !blocked[v.uid]);
  const messages = await Promise.all(visible.map(([id, v]) => messageOut(db, cid, id, v, user.uid, postCard)));
  // Auteurs des messages ET des messages cités (nom affiché dans la citation).
  const authors = await profilesByUid(db, [...messages.map((x) => x.uid), ...messages.map((x) => x.reply?.uid).filter(Boolean)]);
  const result = { messages, authors, hasMore: raw.length === PAGE };
  // Accusés de lecture (discussion privée) : où en est l'autre participant.
  if (c.type === "dm" && m) {
    const other = (c.dmUids || []).find((u) => u !== user.uid);
    const om = other ? await membership(db, cid, other) : null;
    result.peerReadAt = om ? Number(om.lastReadAt) || 0 : 0;
    // Dernier message lu par l'autre participant (plus fiable que l'heure).
    if (om?.lastReadMid) result.peerReadMid = om.lastReadMid;
  }
  if (m && c.type === "group") result.readCount = await groupReadCounts(db, cid, messages, user.uid);
  return result;
}

// Un membre a-t-il lu le message `mid` (envoyé à `at`) ? Clés push triées
// dans le temps : dernier message lu au moins aussi récent ; anciens membres
// sans `lastReadMid` : heure de dernière lecture.
function hasRead(member, mid, at) {
  if (!member) return false;
  if (member.lastReadMid) return member.lastReadMid >= mid;
  return (Number(member.lastReadAt) || 0) > at;
}

// Groupe : combien de membres ont lu chacun de MES messages récents.
async function groupReadCounts(db, cid, messages, uid) {
  const mine = messages.filter((x) => x.uid === uid && !x.deleted);
  if (!mine.length) return {};
  const members = (await read(db, `${P.members}/${cid}`)) || {};
  const others = Object.entries(members).filter(([u]) => u !== uid).map(([, v]) => v);
  return Object.fromEntries(mine.map((x) => [x.id, others.filter((v) => hasRead(v, x.id, x.at)).length]));
}

// « Infos du message » (ses propres messages) : qui l'a lu, qui ne l'a pas
// encore lu. L'heure exacte de lecture n'est pas enregistrée ; une chaîne
// ne donne que des totaux (abonnés trop nombreux, listes non publiques).
const INFO_LIST_MAX = 200;
async function messageInfo(db, user, body) {
  const cid = key(body.cid, "Discussion");
  const mid = key(body.mid, "Message");
  const { c } = await requireMember(db, cid, user.uid);
  const msg = await read(db, `${P.messages}/${cid}/${mid}`);
  if (!msg || msg.deleted) fail(404, "Message introuvable.");
  if (msg.uid !== user.uid) fail(403, "Les infos ne sont disponibles que pour vos messages.");
  const members = (await read(db, `${P.members}/${cid}`)) || {};
  const others = Object.entries(members).filter(([u, v]) => u !== user.uid && v);
  const readers = others.filter(([, v]) => hasRead(v, mid, msg.at)).map(([u]) => u);
  const pending = others.filter(([, v]) => !hasRead(v, mid, msg.at)).map(([u]) => u);
  const out = { at: msg.at, editedAt: msg.editedAt || null, readCount: readers.length, total: others.length };
  if (c.type === "channel") return out;
  const profiles = await profilesByUid(db, [...readers, ...pending].slice(0, INFO_LIST_MAX * 2));
  const pick = (uids) => uids.slice(0, INFO_LIST_MAX).map((u) => profiles[u] ? { uid: u, displayName: profiles[u].displayName, handle: profiles[u].handle, photo: profiles[u].photo || "" } : null).filter(Boolean);
  return { ...out, read: pick(readers), pending: pick(pending) };
}

// Notifications façon messagerie : chaque message notifie (regroupés par
// discussion : même étiquette, la notification est remplacée et ressonne),
// livrée immédiatement (chemin rapide, après la réponse HTTP).
// Titre avec le nombre de messages non lus, corps avec le DERNIER message
// seulement (la notification remplacée n'empile pas l'historique).
// Seul le premier message d'une série entre dans le centre de notifications
// (et part sur WhatsApp si activé) ; les suivants ne sont que des push.
const UNREAD_WINDOW = 10;

async function notifyRecipients(db, cid, c, sender, mid, mentioned = []) {
  // Membres et derniers messages lus en parallèle.
  const [members, snap] = await Promise.all([
    read(db, `${P.members}/${cid}`).then((v) => v || {}),
    db.ref(P.messages + "/" + cid).limitToLast(UNREAD_WINDOW).once("value"),
  ]);
  // Membres cités : notifiés même s'ils ont coupé les notifications du groupe.
  const recipients = Object.entries(members).filter(([uid, v]) => uid !== sender.uid && v && (!v.muted || mentioned.includes(uid)));
  // Bip dans l'application ouverte : les mêmes destinataires.
  const rings = Object.fromEntries(recipients.map(([uid]) => [uid, { cid, mid, ...(mentioned.includes(uid) ? { mention: true } : {}) }]));
  const signalled = c.type !== "channel" ? inboxSignal(db, Object.keys(members), rings) : null;
  if (!recipients.length) { await signalled; return; }
  const recent = [];
  snap.forEach((child) => { const v = child.val(); if (v && !v.deleted) recent.push({ ...v, id: child.key }); });
  const dm = c.type === "dm";
  const profiles = dm ? {} : await profilesByUid(db, recent.map((v) => v.uid).filter((uid) => uid !== sender.uid));
  const senderName = sender.profile.displayName || sender.profile.handle || "Asrar-chat";
  const nameOf = (uid) => (uid === sender.uid ? senderName : profiles[uid]?.displayName || profiles[uid]?.handle || "Membre");
  // Photo affichée dans la notification (comme une messagerie) : celle de
  // l'expéditeur en privé, celle du groupe/de la chaîne sinon.
  const photo = String((dm ? sender.profile.photo : c.photo || sender.profile.photo) || "");
  const chatRef = { cid, mid, ...(/^https:\/\//.test(photo) ? { icon: photo.slice(0, 500) } : {}) };

  // Les non-lus d'un membre forment la fin de `recent` : même nombre → même texte.
  const groups = new Map();
  const tagged = [];
  for (const [uid, v] of recipients) {
    if (mentioned.includes(uid)) { tagged.push(uid); continue; }
    const lastRead = Number(v.lastReadAt) || 0;
    // Clés push triées dans le temps ; sans message lu, l'heure d'arrivée suffit.
    const isUnread = (x) => (v.lastReadMid ? x.id > v.lastReadMid : x.at >= lastRead);
    const count = recent.filter((x) => x.uid !== uid && isUnread(x)).length;
    if (!count) continue;
    // Début de série : ce message est le seul non lu.
    const first = count === 1;
    const k = count + ":" + (first ? 1 : 0);
    if (!groups.has(k)) groups.set(k, { count, first, uids: [] });
    groups.get(k).uids.push(uid);
  }
  const self = recent.find((x) => x.id === mid);
  const mentionNotice = tagged.length && self ? notifyUsersNow(db, tagged, {
    type: NOTIF_TYPES.ASRAR_CHAT,
    title: `${senderName} vous a mentionné`,
    body: `${c.title || "Groupe"} : ${preview(self)}`,
    senderName,
    excludeDevicesOf: sender.uid,
    targetUrl: "/asrar-chat?c=" + cid,
    meta: { tagSuffix: cid, chat: chatRef },
  }, { eventId: `ac-mention:${cid}:${mid}` }).catch((error) => reportError("asrar-chat-notify", error)) : null;
  await Promise.all([signalled, mentionNotice, ...[...groups.entries()].map(([k, g]) => {
    const unread = recent.filter((x) => x.uid !== g.uids[0]).slice(-g.count);
    const more = g.count >= UNREAD_WINDOW;
    const label = g.count > 1 ? ` (${g.count}${more ? "+" : ""} nouveaux messages)` : "";
    const last = unread[unread.length - 1];
    const line = last ? (dm ? preview(last) : `${nameOf(last.uid)} : ${preview(last)}`) : "";
    return notifyUsersNow(db, g.uids, {
      type: NOTIF_TYPES.ASRAR_CHAT,
      title: (dm ? senderName : c.title || "Asrar-chat") + label,
      body: line,
      senderName,
      excludeDevicesOf: sender.uid, // jamais sur le téléphone de l'auteur
      targetUrl: "/asrar-chat?c=" + cid,
      meta: { tagSuffix: cid, chat: chatRef },
      ...(g.first ? {} : { inApp: false, whatsapp: false }),
    }, { eventId: `ac-msg:${cid}:${mid}:${k}` }).catch((error) => reportError("asrar-chat-notify", error));
  })]);
}

// « @pseudo » d'un message de groupe → { pseudo: uid } des membres cités
// (jamais l'auteur ; pseudonymes inconnus ou non membres ignorés).
async function resolveMentions(db, cid, c, text, authorUid) {
  if (c.type !== "group" || !text) return null;
  const handles = mentionHandles(text);
  if (!handles.length) return null;
  const pairs = await Promise.all(handles.map(async (h) => {
    const uid = await read(db, P.handles + "/" + h);
    if (!uid || uid === authorUid || !(await membership(db, cid, uid))) return null;
    return [h, uid];
  }));
  const found = pairs.filter(Boolean);
  return found.length ? Object.fromEntries(found) : null;
}

// Membres d'un groupe proposés après « @ » (pseudonyme, nom, photo).
async function listMentionables(db, user, body) {
  const cid = key(body.cid, "Discussion");
  const { c } = await requireMember(db, cid, user.uid);
  if (c.type !== "group") return { members: [] };
  const members = (await read(db, `${P.members}/${cid}`)) || {};
  const uids = Object.keys(members).filter((u) => u !== user.uid && members[u]).slice(0, 500);
  const profiles = await profilesByUid(db, uids);
  return {
    members: uids.filter((u) => profiles[u]?.handle)
      .map((u) => ({ uid: u, handle: profiles[u].handle, displayName: profiles[u].displayName || profiles[u].handle, photo: profiles[u].photo || "" }))
      .sort((a, b) => a.displayName.localeCompare(b.displayName, "fr")),
  };
}

async function sendMessage(db, user, body) {
  const profile = await requireProfile(db, user);
  await assertNotSuspended(db, user.uid);
  const cid = key(body.cid, "Discussion");
  const { c, m } = await requireMember(db, cid, user.uid);
  if (!canPost(c, m)) fail(403, "Seuls les administrateurs publient dans cette chaîne.");
  if (c.type === "dm") {
    const other = (c.dmUids || []).find((u) => u !== user.uid);
    if (await isBlocked(db, other, user.uid)) fail(403, "Ce compte n'accepte pas vos messages.");
    if (await isBlocked(db, user.uid, other)) fail(403, "Vous avez bloqué ce compte. Débloquez-le pour lui écrire.");
  }
  const msg = { uid: user.uid, at: Date.now() };
  const text = cleanParagraph(body.text, MESSAGE_MAX);
  if (text) msg.text = text;
  if (body.asset) {
    const asset = normalizeAsset(body.asset, user.uid, "private");
    if (!asset) fail(400, "Pièce jointe invalide. Renvoyez-la.");
    msg.asset = asset;
  }
  if (body.postId) {
    const post = await read(db, P.posts + "/" + key(body.postId, "Publication"));
    if (!post || post.status !== "published") fail(404, "Publication introuvable.");
    if (post.sellerUid !== user.uid && !body.forwarded) fail(403, "Vous ne pouvez publier que vos propres contenus.");
    msg.postId = body.postId;
  }
  if (body.poll) {
    const poll = normalizePoll(body.poll, msg.at);
    if (poll.error) fail(400, POLL_ERRORS[poll.error]);
    msg.poll = poll.value;
    delete msg.text;
    delete msg.asset;
  }
  if (body.sticker != null) {
    if (!stickerById(body.sticker)) fail(400, "Sticker inconnu.");
    msg.sticker = body.sticker;
    delete msg.text;
    delete msg.asset;
  }
  if (!msg.text && !msg.asset && !msg.postId && !msg.poll && !msg.sticker) fail(400, "Message vide.");
  const mentions = await resolveMentions(db, cid, c, msg.text, user.uid);
  if (mentions) msg.mentions = mentions;
  if (body.replyTo && isValidKey(body.replyTo) && (await read(db, `${P.messages}/${cid}/${body.replyTo}`))) msg.replyTo = body.replyTo;
  const ref = db.ref(P.messages + "/" + cid).push();
  await db.ref().update({
    [`${P.messages}/${cid}/${ref.key}`]: msg,
    [`${P.convs}/${cid}/lastAt`]: msg.at,
    [`${P.convs}/${cid}/lastPreview`]: preview(msg),
    [`${P.members}/${cid}/${user.uid}/lastReadAt`]: msg.at,
    [`${P.members}/${cid}/${user.uid}/lastReadMid`]: ref.key,
  });
  await signal(db, cid);
  // Sur Vercel : notifications après la réponse, l'expéditeur n'attend pas.
  await afterResponse(notifyRecipients(db, cid, c, { uid: user.uid, profile }, ref.key, mentions ? Object.values(mentions) : [])
    .catch((error) => reportError("asrar-chat-notify", error)));
  return { id: ref.key, at: msg.at };
}

async function mutateMessage(db, user, body, kind) {
  const cid = key(body.cid, "Discussion");
  const mid = key(body.mid, "Message");
  const { c, m } = await requireMember(db, cid, user.uid);
  const ref = db.ref(`${P.messages}/${cid}/${mid}`);
  const current = await read(db, `${P.messages}/${cid}/${mid}`);
  if (!current || current.deleted) fail(404, "Message introuvable.");
  if (kind === "edit") {
    if (current.uid !== user.uid) fail(403, "Seul l'auteur peut modifier ce message.");
    if (current.postId) fail(400, "Modifiez la publication elle-même.");
    const text = cleanParagraph(body.text, MESSAGE_MAX);
    if (!text && !current.asset) fail(400, "Message vide.");
    // Mentions recalculées (sans nouvelle notification).
    await ref.update({ text, editedAt: Date.now(), mentions: await resolveMentions(db, cid, c, text, user.uid) });
  } else if (kind === "delete") {
    if (current.uid !== user.uid && !canModerate(m)) fail(403, "Seul l'auteur ou un administrateur peut supprimer ce message.");
    await db.ref().update({
      [`${P.messages}/${cid}/${mid}`]: { uid: current.uid, at: current.at, deleted: true, deletedBy: user.uid },
      [`${P.threads}/${cid}/${mid}`]: null,
      [`${P.pollVotes}/${cid}/${mid}`]: null,
    });
    await refreshLastPreview(db, cid);
    if (current.uid !== user.uid) await audit(db, user.uid, "message.delete", { cid, mid, author: current.uid });
  } else if (kind === "react") {
    const emoji = body.emoji == null ? null : String(body.emoji);
    if (emoji !== null && !REACTIONS.includes(emoji)) fail(400, "Réaction invalide.");
    await db.ref(`${P.messages}/${cid}/${mid}/reactions/${user.uid}`).set(emoji);
  }
  void c;
  await signal(db, cid);
  return { ok: true };
}

// Aperçu de la discussion (liste) : dernier message encore visible.
async function refreshLastPreview(db, cid) {
  const snap = await db.ref(P.messages + "/" + cid).orderByKey().limitToLast(20).once("value");
  let last = null;
  snap.forEach((child) => { const v = child.val(); if (v && !v.deleted) last = v; });
  await db.ref(P.convs + "/" + cid).update({ lastPreview: last ? preview(last) : "" });
}

async function forwardMessage(db, user, body) {
  const from = key(body.cid, "Discussion");
  const mid = key(body.mid, "Message");
  await requireReader(db, from, user.uid);
  const source = await read(db, `${P.messages}/${from}/${mid}`);
  if (!source || source.deleted) fail(404, "Message introuvable.");
  if (source.poll) fail(400, "Un sondage ne peut pas être transféré.");
  const targets = (Array.isArray(body.to) ? body.to : [body.to]).filter(isValidKey).slice(0, 5);
  if (!targets.length) fail(400, "Choisissez une discussion.");
  const results = [];
  for (const to of targets) {
    const { c, m } = await requireMember(db, to, user.uid);
    if (!canPost(c, m)) fail(403, "Vous ne pouvez pas publier dans « " + (c.title || "cette discussion") + " ».");
    const msg = { uid: user.uid, at: Date.now(), forwarded: true };
    if (source.text) msg.text = source.text;
    if (source.asset) msg.asset = source.asset;
    if (source.postId) msg.postId = source.postId;
    if (source.sticker) msg.sticker = source.sticker;
    const ref = db.ref(P.messages + "/" + to).push();
    await db.ref().update({
      [`${P.messages}/${to}/${ref.key}`]: msg,
      [`${P.convs}/${to}/lastAt`]: msg.at,
      [`${P.convs}/${to}/lastPreview`]: preview(msg),
      [`${P.members}/${to}/${user.uid}/lastReadAt`]: msg.at,
      [`${P.members}/${to}/${user.uid}/lastReadMid`]: ref.key,
    });
    await signal(db, to);
    results.push(ref.key);
  }
  return { ok: true, ids: results };
}

// ── Présence ───────────────────────────────────────────────────────────────
// En ligne dans la discussion : nombre (et liste pour qui peut voir les
// membres : groupe, ou administrateurs d'une chaîne), présence du
// correspondant d'une discussion privée.
async function onlineStatus(db, user, body) {
  const cid = key(body.cid, "Discussion");
  const { c, m } = await requireReader(db, cid, user.uid);
  await touchPresence(db, user.uid);
  if (c.type === "dm") {
    const other = (c.dmUids || []).find((u) => u !== user.uid);
    const at = other ? Number(await read(db, "ac_presence/" + other)) || 0 : 0;
    return { count: isOnline(at, Date.now()) ? 2 : 1, peerLastSeenAt: at };
  }
  const uids = await onlineMembers(db, cid);
  const out = { count: uids.length };
  if (m && (c.type === "group" || canModerate(m))) {
    const profiles = await profilesByUid(db, uids.slice(0, 200));
    out.members = uids.map((uid) => profiles[uid]).filter(Boolean)
      .map((p) => ({ uid: p.uid, displayName: p.displayName, handle: p.handle, photo: p.photo || "" }));
  }
  return out;
}

// ── Sondages ───────────────────────────────────────────────────────────────
async function votePoll(db, user, body) {
  const cid = key(body.cid, "Discussion");
  const mid = key(body.mid, "Message");
  await requireMember(db, cid, user.uid);
  await assertNotSuspended(db, user.uid);
  const msg = await read(db, `${P.messages}/${cid}/${mid}`);
  if (!msg || msg.deleted || !msg.poll) fail(404, "Sondage introuvable.");
  if (Date.now() >= msg.poll.endsAt) fail(409, "Ce sondage est terminé.");
  const choices = normalizeVote(body.choices, msg.poll);
  if (!choices) fail(400, "Une seule réponse possible.");
  await db.ref(`${P.pollVotes}/${cid}/${mid}/${user.uid}`).set(choices.length ? choices : null);
  await signal(db, cid);
  const votes = await read(db, `${P.pollVotes}/${cid}/${mid}`);
  return { poll: pollResults(msg.poll, votes, user.uid, Date.now()) };
}

// ── Discussion parallèle : commentaires d'un message ───────────────────────
const THREAD_PAGE = 200;

async function listThread(db, user, body, postCard) {
  const cid = key(body.cid, "Discussion");
  const mid = key(body.mid, "Message");
  const { m, c } = await requireReader(db, cid, user.uid);
  const parent = await read(db, `${P.messages}/${cid}/${mid}`);
  if (!parent || parent.deleted) fail(404, "Message introuvable.");
  const snap = await db.ref(`${P.threads}/${cid}/${mid}`).orderByKey().limitToLast(THREAD_PAGE).once("value");
  const blocked = (await read(db, `${P.blocks}/${user.uid}`)) || {};
  const comments = [];
  snap.forEach((child) => {
    const v = child.val();
    if (!v || !v.uid || blocked[v.uid]) return;
    const likes = v.likes && typeof v.likes === "object" ? v.likes : {};
    const out = { id: child.key, uid: v.uid, at: v.at, text: v.text || "", likes: Object.keys(likes).length, liked: !!likes[user.uid] };
    if (v.replyTo) out.replyTo = v.replyTo;
    comments.push(out);
  });
  comments.sort((a, b) => (a.at || 0) - (b.at || 0));
  // Réponse : auteur et extrait du commentaire cité (ou « supprimé »).
  const byId = new Map(comments.map((x) => [x.id, x]));
  for (const x of comments) {
    if (!x.replyTo) continue;
    const q = byId.get(x.replyTo);
    x.replyTo = q ? { id: q.id, uid: q.uid, text: cleanLine(q.text, 120) } : { id: x.replyTo, deleted: true };
  }
  const message = await messageOut(db, cid, mid, parent, user.uid, postCard);
  const authors = await profilesByUid(db, [parent.uid, ...comments.map((x) => x.uid)]);
  return { message, comments, authors, canComment: !!m, canModerate: canModerate(m), convType: c.type };
}

async function sendComment(db, user, body) {
  const profile = await requireProfile(db, user);
  await assertNotSuspended(db, user.uid);
  const cid = key(body.cid, "Discussion");
  const mid = key(body.mid, "Message");
  const { c } = await requireMember(db, cid, user.uid);
  const parent = await read(db, `${P.messages}/${cid}/${mid}`);
  if (!parent || parent.deleted) fail(404, "Message introuvable.");
  if (c.type === "dm") {
    const other = (c.dmUids || []).find((u) => u !== user.uid);
    if (await isBlocked(db, other, user.uid)) fail(403, "Ce compte n'accepte pas vos messages.");
  }
  const text = cleanParagraph(body.text, COMMENT_MAX);
  if (!text) fail(400, "Commentaire vide.");
  // Réponse à un commentaire du même fil.
  let quoted = null;
  if (body.replyTo) {
    const rid = key(body.replyTo, "Commentaire");
    quoted = await read(db, `${P.threads}/${cid}/${mid}/${rid}`);
    if (!quoted) fail(404, "Le commentaire auquel vous répondez a été supprimé.");
    quoted.id = rid;
  }
  const at = Date.now();
  const ref = db.ref(`${P.threads}/${cid}/${mid}`).push();
  await ref.set({ uid: user.uid, at, text, ...(quoted ? { replyTo: quoted.id } : {}) });
  await db.ref(`${P.messages}/${cid}/${mid}/comments`).transaction((n) => (Number(n) || 0) + 1);
  await signal(db, cid);
  // L'auteur du message est prévenu (sauf s'il commente lui-même, ou a coupé la discussion).
  if (parent.uid !== user.uid) {
    const pm = await membership(db, cid, parent.uid);
    if (pm && !pm.muted) {
      const name = profile.displayName || profile.handle || "Un membre";
      await afterResponse(notifyUsersNow(db, [parent.uid], {
        type: NOTIF_TYPES.ASRAR_CHAT,
        title: `${name} a commenté votre message` + (c.type !== "dm" && c.title ? ` · ${c.title}` : ""),
        body: cleanLine(text, 140),
        senderName: name,
        targetUrl: "/asrar-chat?c=" + cid + "&t=" + mid,
        meta: { tagSuffix: cid + "-t" },
      }, { eventId: `ac-comment:${cid}:${mid}:${ref.key}` }).catch((error) => reportError("asrar-chat-notify", error)));
    }
  }
  // L'auteur du commentaire cité est prévenu de la réponse.
  if (quoted && quoted.uid !== user.uid && quoted.uid !== parent.uid) {
    const qm = await membership(db, cid, quoted.uid);
    if (qm && !qm.muted) {
      const name = profile.displayName || profile.handle || "Un membre";
      await afterResponse(notifyUsersNow(db, [quoted.uid], {
        type: NOTIF_TYPES.ASRAR_CHAT,
        title: `${name} a répondu à votre commentaire` + (c.type !== "dm" && c.title ? ` · ${c.title}` : ""),
        body: cleanLine(text, 140),
        senderName: name,
        targetUrl: "/asrar-chat?c=" + cid + "&t=" + mid,
        meta: { tagSuffix: cid + "-t" },
      }, { eventId: `ac-comment-reply:${cid}:${mid}:${ref.key}` }).catch((error) => reportError("asrar-chat-notify", error)));
    }
  }
  return { id: ref.key, at };
}

// « J'aime » sur un commentaire : bascule (un par membre).
async function likeComment(db, user, body) {
  const cid = key(body.cid, "Discussion");
  const mid = key(body.mid, "Message");
  const tid = key(body.tid, "Commentaire");
  await requireMember(db, cid, user.uid);
  const path = `${P.threads}/${cid}/${mid}/${tid}`;
  if (!(await read(db, path))) fail(404, "Commentaire introuvable.");
  const res = await db.ref(`${path}/likes/${user.uid}`).transaction((cur) => (cur ? null : Date.now()));
  const liked = !!(res && res.snapshot && res.snapshot.val());
  const likes = (await read(db, `${path}/likes`)) || {};
  // Commentaire supprimé entre-temps : ne pas laisser de « j'aime » orphelin.
  if (!(await read(db, `${path}/uid`))) { await db.ref(`${path}`).remove(); fail(404, "Commentaire introuvable."); }
  return { liked, likes: Object.keys(likes).length };
}

async function deleteComment(db, user, body) {
  const cid = key(body.cid, "Discussion");
  const mid = key(body.mid, "Message");
  const tid = key(body.tid, "Commentaire");
  const { m } = await requireMember(db, cid, user.uid);
  const current = await read(db, `${P.threads}/${cid}/${mid}/${tid}`);
  if (!current) fail(404, "Commentaire introuvable.");
  if (current.uid !== user.uid && !canModerate(m)) fail(403, "Seul l'auteur ou un administrateur peut supprimer ce commentaire.");
  await db.ref(`${P.threads}/${cid}/${mid}/${tid}`).remove();
  await db.ref(`${P.messages}/${cid}/${mid}/comments`).transaction((n) => {
    if (n === null) return n; // message supprimé entre-temps : rien à recréer
    const next = Math.max(0, (Number(n) || 0) - 1);
    return next || null;
  });
  if (current.uid !== user.uid) await audit(db, user.uid, "comment.delete", { cid, mid, tid, author: current.uid });
  await signal(db, cid);
  return { ok: true };
}

async function markRead(db, user, body) {
  const cid = key(body.cid, "Discussion");
  const { m } = await requireMember(db, cid, user.uid);
  const snap = await db.ref(P.messages + "/" + cid).orderByKey().limitToLast(1).once("value");
  let last = null;
  snap.forEach((child) => { last = child.key; });
  // Déjà à jour : aucune écriture ni signal (sinon deux participants
  // connectés se réveilleraient mutuellement sans fin).
  if (!last || m.lastReadMid === last) return { ok: true };
  const update = { lastReadAt: Date.now() };
  if (last) update.lastReadMid = last;
  await db.ref(`${P.members}/${cid}/${user.uid}`).update(update);
  await touchPresence(db, user.uid);
  await signal(db, cid);
  return { ok: true };
}

module.exports = {
  listConvs, openDm, createConv, getConv, joinConv, leaveConv, updateConv, listMembers, setMemberRole,
  listJoinRequests, decideJoinRequest,
  removeMember, setMuted, listMessages, listMentionables, sendMessage, mutateMessage, forwardMessage, markRead, messageInfo,
  requireReader, membership, onlineStatus, votePoll, listThread, sendComment, deleteComment, likeComment,
};
