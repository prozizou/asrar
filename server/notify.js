// Producteurs : persistance rapide dans la file, jamais de diffusion massive
// dans la requête utilisateur. Le worker gère les envois et les reprises.
const { enqueueNotification, prepareNotification, prepareDirectDeliveries } = require("./notificationQueue");
const { scheduleNotifications, deliverNow } = require("./notificationScheduler");
const { MAX_PER_USER } = require("./notificationStore");
const { invalidatePublicCatalog } = require("./publicCatalogCache");

function userAudience(uids) {
  return { type: "users", uids: [...new Set(uids)].filter(Boolean).sort() };
}

async function notifyUsers(db, uids, notif, options = {}) {
  const audience = userAudience(uids);
  if (!audience.uids.length) return null;
  const id = await enqueueNotification(db, audience, notif, options.eventId);
  scheduleNotifications(db);
  return id;
}

// Messages de discussion : une tâche par destinataire écrite d'un coup, puis
// livrée immédiatement en parallèle (quelques centaines de ms), sans attendre
// la diffusion ni le passage du worker.
async function notifyUsersNow(db, uids, notif, options = {}) {
  const audience = userAudience(uids);
  if (!audience.uids.length) return null;
  const direct = prepareDirectDeliveries(audience.uids, notif, options.eventId);
  await db.ref().update(direct.updates);
  deliverNow(db, direct.ids);
  return direct.id;
}

async function notifyAllUsers(db, notif, options = {}) {
  // L'annuaire n'est lu que par pages par le worker.
  const id = await enqueueNotification(db, { type: "all" }, notif, options.eventId);
  scheduleNotifications(db);
  return id;
}

// Publication ou activation : modification métier et tâche partagent une
// écriture Firebase atomique. Chaque nouvel événement reçoit sa propre clé.
async function publishAndNotify(db, path, record, notif, options) {
  const audience = options.uids ? userAudience(options.uids) : { type: "all" };
  const updates = Object.fromEntries(Object.entries(record).map(([key, value]) => [`${path}/${key}`, value]));
  // `immediate` (messages de discussion ciblés) : livraisons directes.
  if (options.immediate && audience.type === "users") {
    const direct = prepareDirectDeliveries(audience.uids, notif, options.eventId);
    Object.assign(updates, direct.updates);
    await db.ref().update(updates);
    invalidatePublicCatalog(db, path);
    deliverNow(db, direct.ids);
    return direct.id;
  }
  const job = prepareNotification(audience, notif, options.eventId);
  updates[`notification_jobs/${job.id}`] = job.value;
  await db.ref().update(updates);
  invalidatePublicCatalog(db, path);
  scheduleNotifications(db);
  return job.id;
}

module.exports = { notifyUsers, notifyUsersNow, notifyAllUsers, publishAndNotify, MAX_PER_USER };
