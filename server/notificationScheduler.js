const { waitUntil } = require("@vercel/functions");
const { processNotificationQueue, deliverJobsNow } = require("./notificationWorker");
const { reportError } = require("./log");

// Vercel prolonge l'exécution après la réponse HTTP. Le cron reprend les
// tâches interrompues. En local/tests, le worker est lancé explicitement.
function scheduleNotifications(db) {
  if (process.env.VERCEL !== "1") return;
  waitUntil(processNotificationQueue(db).catch((error) => reportError("notification-worker", error)));
}

// Chemin rapide : livraison immédiate et parallèle des tâches indiquées,
// après la réponse HTTP. Le cron reprend tout ce qui n'a pas abouti.
function deliverNow(db, ids) {
  if (process.env.VERCEL !== "1" || !ids.length) return;
  waitUntil(deliverJobsNow(db, ids).catch((error) => reportError("notification-fast", error)));
}

// Travail de fond après la réponse (Vercel) ; ailleurs (tests, local), il
// est attendu pour rester déterministe.
function afterResponse(promise) {
  if (process.env.VERCEL === "1") { waitUntil(promise); return Promise.resolve(); }
  return promise;
}

module.exports = { scheduleNotifications, deliverNow, afterResponse };
