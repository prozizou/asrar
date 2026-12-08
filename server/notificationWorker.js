const { claimJob, expandAudience, updateOwned, retryJob, TERMINAL_TIME, MAX_ATTEMPTS } = require("./notificationQueue");
const { deliverNotification, mapBounded } = require("./notificationTransport");
const { reportError } = require("./log");
const { notificationIsCurrent } = require("./notificationValidity");
const { sweepExpiredNotifications } = require("./notificationStore");

async function cleanupNotificationJobs(db, now) {
  // Tâches terminées gardées 24 h, comme les notifications elles-mêmes.
  const cutoff = now - 86400000;
  const snap = await db.ref("notification_jobs").orderByChild("finishedAt")
    .startAt(1).endAt(cutoff).limitToFirst(50).once("value");
  const ids = [];
  snap.forEach((child) => { ids.push(child.key); });
  await mapBounded(ids, 4, (id) => db.ref(`notification_jobs/${id}`).transaction((job) => {
    // Une relance administrateur concurrente doit conserver sa tâche.
    if (!job) return null;
    if (["completed", "dead"].includes(job.status) && job.finishedAt > 0 && job.finishedAt <= cutoff) return null;
    return;
  }));
}

// Traite une tâche : bail, validité, diffusion ou livraison, puis état
// final (terminée, à reprendre, morte). Partagé par le worker et le chemin
// rapide (deliverJobsNow).
async function runJob(db, id, { now, deliver, stats }) {
  const job = await claimJob(db, id, now());
  if (!job) { stats.busy++; return; }
  stats.processed++;
  try {
    if (job.attempts > MAX_ATTEMPTS) {
      throw Object.assign(new Error("Livraison interrompue trop souvent."), { code: "REPEATED_INTERRUPTION" });
    }
    if (!(await notificationIsCurrent(db, job.notification, now()))) {
      await updateOwned(db, job.id, job.owner, (current) => ({ ...current,
        status: "completed", owner: null, availableAt: TERMINAL_TIME, finishedAt: now(), skippedReason: "obsolete" }));
      stats.skipped++;
      return;
    }
    if (job.kind === "fanout") {
      if ((await expandAudience(db, job, now())).completed) stats.completed++;
    }
    else if (job.kind === "delivery") {
      const result = await deliver(db, job, { now });
      await updateOwned(db, job.id, job.owner, (current) => ({
        ...current, status: result?.pending ? "queued" : result?.dead ? "dead" : "completed", owner: null,
        availableAt: result?.pending ? result.availableAt ?? now() : TERMINAL_TIME,
        ...(result?.dead ? { lastError: { code: "DEVICE_DELIVERY_FAILED", at: now() } } : {}),
        ...(result?.pending ? { attempts: 0 } : { finishedAt: now() }),
      }));
      if (result?.dead) stats.dead++;
      else if (!result?.pending) stats.completed++;
      else if (result.availableAt > now()) stats.retried++;
    } else throw Object.assign(new Error("Type de tâche inconnu."), { code: "INVALID_JOB" });
  } catch (error) {
    if (error?.code === "LEASE_LOST") { stats.busy++; return; }
    if (await retryJob(db, job, error, now())) stats.dead++;
    else stats.retried++;
  }
}

// Chemin rapide : livre tout de suite les tâches qui viennent d'être écrites,
// en parallèle, sans attendre le balayage de la file. Ce qui échoue reste
// dans la file avec sa date de reprise ; le cron s'en charge.
async function deliverJobsNow(db, ids, options = {}) {
  const now = options.now || Date.now;
  const deliver = options.deliver || deliverNotification;
  const stats = { processed: 0, completed: 0, retried: 0, dead: 0, busy: 0, skipped: 0 };
  await mapBounded(ids, 16, (id) => runJob(db, id, { now, deliver, stats }));
  if (stats.dead) await reportError("notification-fast:dead", new Error("Notifications en échec définitif."), { count: stats.dead });
  return stats;
}

async function processNotificationQueue(db, options = {}) {
  const now = options.now || Date.now;
  const deliver = options.deliver || deliverNotification;
  const deadline = now() + (options.budgetMs || 35000);
  const maxJobs = options.maxJobs || 40;
  const stats = { processed: 0, completed: 0, retried: 0, dead: 0, busy: 0, skipped: 0 };
  while (stats.processed < maxJobs && now() < deadline) {
    const snap = await db.ref("notification_jobs").orderByChild("availableAt")
      .startAt(0).endAt(now()).limitToFirst(Math.min(4, maxJobs - stats.processed)).once("value");
    const ids = [];
    snap.forEach((child) => { ids.push(child.key); });
    if (!ids.length) break;
    const processedBefore = stats.processed;
    await mapBounded(ids, 4, (id) => runJob(db, id, { now, deliver, stats }));
    if (stats.processed === processedBefore) break;
  }
  await cleanupNotificationJobs(db, now());
  try { stats.swept = (await sweepExpiredNotifications(db, now())).removed; }
  catch (error) { await reportError("notification-sweep", error); }
  await db.ref("cron_health/notifications").set({ at: now(), ...stats });
  if (stats.dead) await reportError("notification-worker:dead", new Error("Notifications en échec définitif."), { count: stats.dead });
  return stats;
}

module.exports = { processNotificationQueue, cleanupNotificationJobs, deliverJobsNow };
