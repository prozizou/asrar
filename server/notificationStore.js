// Centre de notifications (RTDB notifications/{uid}) : chaque notification
// est effacée 24 h après sa création, lue ou non, pour garder la base légère.
// Trois moments de purge, sans balayage coûteux :
//   • à chaque nouvelle notification (même transaction que l'insertion) ;
//   • à l'ouverture du centre (pages/api/notifications.js) ;
//   • par le cron des notifications (toutes les 5 min), qui parcourt peu à
//     peu tous les comptes, y compris ceux qui ne reviennent plus.
const MAX_PER_USER = 200;
const NOTIFICATION_TTL_MS = 24 * 3600 * 1000;
/** Comptes parcourus à chaque passage du cron (curseur persistant). */
const SWEEP_USERS = 40;
const SWEEP_CURSOR = "cron_health/notification_sweep";

const expired = (item, cutoff) => !(Number(item?.createdAt) > cutoff);

async function storeNotification(db, uid, record, notificationId = null, now = Date.now()) {
  const ref = db.ref("notifications/" + uid);
  const key = notificationId || ref.push().key;
  const cutoff = now - NOTIFICATION_TTL_MS;
  // Insertion et purge partagent la même transaction. Une publication
  // concurrente ne peut pas être effacée par une lecture-écriture périmée.
  await ref.transaction((current) => {
    if (current?.[key]) return current; // conserve notamment le statut lu
    const items = { ...(current || {}), [key]: record };
    for (const k of Object.keys(items)) if (k !== key && expired(items[k], cutoff)) delete items[k];
    const keys = Object.keys(items).sort((a, b) =>
      (items[a].createdAt || 0) - (items[b].createdAt || 0) || a.localeCompare(b));
    for (const old of keys.slice(0, Math.max(0, keys.length - MAX_PER_USER))) delete items[old];
    return items;
  });
  return key;
}

/** Efface les notifications de plus de 24 h d'un compte ; renvoie le nombre effacé. */
async function purgeUserNotifications(db, uid, now = Date.now()) {
  const cutoff = now - NOTIFICATION_TTL_MS;
  // createdAt absent (très anciennes notifications) : trié en tête, effacé aussi.
  const snap = await db.ref("notifications/" + uid).orderByChild("createdAt").endAt(cutoff).limitToFirst(MAX_PER_USER * 2).once("value");
  const updates = {};
  snap.forEach((child) => { if (expired(child.val(), cutoff)) updates[child.key] = null; });
  const count = Object.keys(updates).length;
  if (count) await db.ref("notifications/" + uid).update(updates);
  return count;
}

/**
 * Balayage progressif de tous les comptes : SWEEP_USERS par passage, en
 * reprenant après le dernier compte vu ; revient au début une fois la fin
 * atteinte. Renvoie { users, removed }.
 */
async function sweepExpiredNotifications(db, now = Date.now(), users = SWEEP_USERS) {
  const cutoff = now - NOTIFICATION_TTL_MS;
  const cursor = (await db.ref(SWEEP_CURSOR + "/cursor").once("value")).val();
  let query = db.ref("notifications").orderByKey();
  if (typeof cursor === "string" && cursor) query = query.startAfter(cursor);
  const snap = await query.limitToFirst(users).once("value");
  const updates = {};
  let last = null;
  let seen = 0;
  snap.forEach((user) => {
    last = user.key; seen++;
    const items = user.val() || {};
    for (const [k, item] of Object.entries(items)) if (expired(item, cutoff)) updates[`notifications/${user.key}/${k}`] = null;
  });
  if (Object.keys(updates).length) await db.ref().update(updates);
  await db.ref(SWEEP_CURSOR).set({ cursor: seen < users ? null : last, at: now, removed: Object.keys(updates).length });
  return { users: seen, removed: Object.keys(updates).length };
}

module.exports = {
  storeNotification, purgeUserNotifications, sweepExpiredNotifications,
  MAX_PER_USER, NOTIFICATION_TTL_MS, SWEEP_USERS,
};
