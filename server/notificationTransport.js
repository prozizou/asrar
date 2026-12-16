const webpush = require("web-push");
const { replyTarget, signReplyToken } = require("./notificationReply");
const { app } = require("./grant");
const { sendWebPush } = require("./webPush");
const { storeNotification } = require("./notificationStore");
const { updateOwned, MAX_ATTEMPTS } = require("./notificationQueue");
const { channelIdForNotifType, channelById } = require("../lib/pushChannels");
const { whatsappReady, sendWhatsAppNotification, isPermanentWhatsAppError } = require("./whatsapp");

async function mapBounded(values, max, action) {
  let index = 0;
  const errors = [];
  const results = await Promise.allSettled(Array.from({ length: Math.min(max, values.length) }, async () => {
    while (index < values.length) {
      try { await action(values[index++]); }
      catch (error) { errors.push(error); }
    }
  }));
  if (errors.length) throw errors[0];
  const failed = results.find((result) => result.status === "rejected");
  if (failed) throw failed.reason;
}

function vapidReady() {
  const pub = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  const secret = process.env.VAPID_PRIVATE_KEY;
  const subject = process.env.VAPID_SUBJECT;
  if (!pub || !secret || !subject) return false;
  webpush.setVapidDetails(subject, pub, secret);
  return true;
}

// Livraison d'une tâche « delivery » (un destinataire). Pensée pour la
// vitesse d'un message de discussion : copie dans le centre de notifications
// EN PARALLÈLE des envois push (jamais avant), lectures groupées, puis un seul
// enregistrement de l'avancement (succès, échecs, jetons expirés) à la fin.
async function deliverNotification(db, job, { now = Date.now } = {}) {
  const notif = job.notification;
  const { excludeDevicesOf, ...record } = notif;
  const inApp = !job.progress?.inApp && notif.inApp !== false
    ? storeNotification(db, job.uid, record, job.notificationId).then(() => true)
    : Promise.resolve(false);
  inApp.catch(() => {}); // attendu plus bas ; évite un rejet non suivi pendant les envois
  const pushWanted = notif.push !== false;
  const empty = { forEach() {} };
  const skipOwn = pushWanted && excludeDevicesOf && excludeDevicesOf !== job.uid;
  const [settingsSnap, webSnap, fcmSnap, ownWebSnap, ownFcmSnap] = await Promise.all([
    db.ref(`account_settings/${job.uid}`).once("value"),
    pushWanted ? db.ref(`push_subscriptions/${job.uid}`).orderByChild("updatedAt").limitToLast(10).once("value") : empty,
    pushWanted ? db.ref(`fcm_devices/${job.uid}`).orderByChild("updatedAt").limitToLast(10).once("value") : empty,
    // Appareils de l'auteur (même clé = même navigateur ou même téléphone).
    skipOwn ? db.ref(`push_subscriptions/${excludeDevicesOf}`).once("value") : empty,
    skipOwn ? db.ref(`fcm_devices/${excludeDevicesOf}`).once("value") : empty,
  ]);
  const ownDevices = new Set();
  ownWebSnap.forEach((child) => { ownDevices.add("web:" + child.key); });
  ownFcmSnap.forEach((child) => { ownDevices.add("fcm:" + child.key); });
  const settings = settingsSnap.val() || {};
  const pushEnabled = settings.pushEnabled !== false && pushWanted;
  const targets = [];
  // Compte WhatsApp ASRAR PRO : uniquement si l'utilisateur l'a demandé, pour
  // les envois CIBLÉS — une diffusion à tous (facturée par message) seulement
  // si la notification l'autorise explicitement (whatsappBroadcast).
  const wa = settings.whatsapp;
  if (wa?.enabled === true && typeof wa.phone === "string" && notif.whatsapp !== false &&
      (job.audienceType !== "all" || notif.whatsappBroadcast === true) &&
      whatsappReady() && !job.progress?.whatsapp?.main) {
    targets.push({ channel: "whatsapp", key: "main", value: wa.phone });
  }
  if (pushEnabled) {
    webSnap.forEach((child) => {
      if (!job.progress?.web?.[child.key] && !ownDevices.has("web:" + child.key)) targets.push({ channel: "web", key: child.key, value: child.val() });
    });
    fcmSnap.forEach((child) => {
      const device = child.val();
      if (device?.enabled !== false && !job.progress?.fcm?.[child.key] && !ownDevices.has("fcm:" + child.key)) targets.push({ channel: "fcm", key: child.key, value: device });
    });
  }
  const tag = notif.type + (notif.meta?.tagSuffix ? ":" + notif.meta.tagSuffix : "");
  const payload = JSON.stringify({ title: notif.title, body: notif.body, url: notif.targetUrl, tag });
  // Limiter aussi le stockage chez le fournisseur lorsqu'un appareil est hors ligne.
  const ttlMs = Math.max(0, Math.min(86400000, notif.expiresAt == null ? 86400000 : notif.expiresAt - now()));
  const channelId = channelIdForNotifType(notif.type);
  const channel = channelById(channelId);
  const urgent = channel.importance >= 4;
  const eligible = targets.filter((target) => {
    const failure = job.progress?.failures?.[target.channel]?.[target.key];
    return !failure || (failure.attempts < MAX_ATTEMPTS && failure.availableAt <= now());
  });
  // Deux appareils au plus par passage, même si le compte en possède dix
  // (WhatsApp en plus : ce n'est pas un appareil).
  const passTargets = [...eligible.filter((t) => t.channel === "whatsapp"), ...eligible.filter((t) => t.channel !== "whatsapp").slice(0, 2)];
  const acks = [];
  const failures = [];
  await Promise.all(passTargets.map(async (target) => {
    try {
      // FCM n'a pas d'émulateur. Les tests d'intégration ne doivent jamais
      // appeler Google ni un vrai fournisseur push, même avec un jeton semé.
      if (process.env.FIREBASE_TEST_MODE === "true") throw Object.assign(new Error("Push externe désactivé dans les émulateurs."), { code: "EMULATOR_PUSH_DISABLED" });
      if (target.channel === "whatsapp") {
        await sendWhatsAppNotification(target.value, notif);
      } else if (target.channel === "web") {
        // Une configuration Web incorrecte ne bloque jamais FCM.
        if (!vapidReady()) throw Object.assign(new Error("Configuration VAPID absente."), { code: "VAPID_NOT_CONFIGURED" });
        // Urgence « high » : le navigateur réveille l'appareil sans attendre.
        await sendWebPush(target.value, payload, { TTL: Math.floor(ttlMs / 1000), ...(urgent ? { urgency: "high" } : {}) });
      } else {
        // Message de discussion vers un APK qui sait répondre depuis la
        // notification (fcm_devices.inlineReply) : message « data » affiché
        // par l'application elle-même (AsrarMessagingService), avec le bouton
        // « Répondre » et un jeton de réponse propre à ce destinataire.
        const reply = target.value.inlineReply === true ? replyTarget(notif.meta) : null;
        const replyToken = reply ? signReplyToken(job.uid, reply) : "";
        if (replyToken) {
          await app().messaging().send({
            token: target.value.token,
            data: { url: notif.targetUrl, type: notif.type, tag, title: notif.title, body: notif.body, channelId, replyToken },
            android: { ttl: ttlMs, priority: "high" },
          });
        } else {
          await app().messaging().send({
            token: target.value.token, notification: { title: notif.title, body: notif.body },
            data: { url: notif.targetUrl, type: notif.type, tag },
            android: { ttl: ttlMs, priority: urgent ? "high" : "normal",
              notification: { channelId, tag, sound: "asrar_notification.mp3", icon: "ic_stat_asrar", color: "#A78BFA",
                ...(urgent ? { priority: "max", defaultVibrateTimings: true } : {}) } },
          });
        }
      }
      acks.push(target);
    } catch (error) {
      const code = error?.errorInfo?.code || error?.code;
      if (target.channel === "whatsapp") {
        // Numéro sans WhatsApp, modèle refusé… : on n'insiste pas.
        if (isPermanentWhatsAppError(error)) acks.push(target); else failures.push({ target, error });
        return;
      }
      const expired = target.channel === "web" ? [404, 410].includes(error?.statusCode)
        : ["messaging/registration-token-not-registered", "messaging/invalid-registration-token"].includes(code);
      if (!expired) { failures.push({ target, error }); return; }
      const base = target.channel === "web" ? "push_subscriptions" : "fcm_devices";
      await db.ref(`${base}/${job.uid}/${target.key}`).transaction((current) => {
        if (!current) return null;
        // Ne pas supprimer de nouvelles clés enregistrées pendant l'envoi.
        const same = target.channel === "fcm" ? current.token === target.value.token :
          current.endpoint === target.value.endpoint && current.keys?.p256dh === target.value.keys?.p256dh &&
          current.keys?.auth === target.value.keys?.auth;
        return same ? null : undefined;
      }).catch(() => {});
      acks.push(target);
    }
  }));
  const storedInApp = await inApp; // une panne ici relance la tâche (worker)
  // Un seul enregistrement de l'avancement pour tous les canaux.
  const current = await updateOwned(db, job.id, job.owner, (value) => {
    const progress = { ...(value.progress || {}) };
    if (storedInApp) progress.inApp = true;
    for (const t of acks) progress[t.channel] = { ...progress[t.channel], [t.key]: true };
    if (failures.length) {
      const all = { ...(progress.failures || {}) };
      for (const { target: t, error } of failures) {
        const attempts = (all[t.channel]?.[t.key]?.attempts || 0) + 1;
        all[t.channel] = { ...all[t.channel], [t.key]: {
          attempts, availableAt: now() + Math.min(3600000, 60000 * 2 ** (attempts - 1)),
          code: String(error?.errorInfo?.code || error?.code || error?.statusCode || "DELIVERY_ERROR").slice(0, 100),
        } };
      }
      progress.failures = all;
    }
    return { ...value, progress };
  });
  const remaining = targets.filter((target) => !current.progress?.[target.channel]?.[target.key]);
  const active = remaining.filter((target) =>
    (current.progress?.failures?.[target.channel]?.[target.key]?.attempts || 0) < MAX_ATTEMPTS);
  return { pending: active.length > 0, dead: remaining.length > 0 && active.length === 0,
    availableAt: active.length ? Math.min(...active.map((target) =>
      Math.max(now(), current.progress?.failures?.[target.channel]?.[target.key]?.availableAt || 0))) : null };
}

module.exports = { deliverNotification, mapBounded };
