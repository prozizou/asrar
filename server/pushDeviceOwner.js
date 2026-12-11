// server/pushDeviceOwner.js — Un appareil (jeton FCM ou abonnement Web Push)
// n'appartient qu'au DERNIER compte qui l'a enregistré.
//
// fcm_devices/{uid}/{deviceId} et push_subscriptions/{uid}/{subId} sont
// rangés par compte : sur un téléphone où l'on change de compte, le même
// jeton restait inscrit sous l'ancien compte, qui continuait de recevoir les
// notifications — y compris celles des messages envoyés depuis le nouveau.
// push_device_owner/{canal}_{id} = uid permet de retirer l'inscription
// précédente sans parcourir tous les comptes (nœud Admin SDK seulement).

const BASES = { fcm: "fcm_devices", web: "push_subscriptions" };

async function claimDevice(db, channel, deviceId, uid) {
  const ref = db.ref(`push_device_owner/${channel}_${deviceId}`);
  const previous = (await ref.once("value")).val();
  if (previous && previous !== uid) await db.ref(`${BASES[channel]}/${previous}/${deviceId}`).remove();
  if (previous !== uid) await ref.set(uid);
  return previous && previous !== uid ? previous : null;
}

async function releaseDevice(db, channel, deviceId, uid) {
  const ref = db.ref(`push_device_owner/${channel}_${deviceId}`);
  // Premier appel avec null (cache local vide) : ne pas abandonner, Firebase
  // relance avec la vraie valeur ; on n'efface que si c'est bien ce compte.
  await ref.transaction((current) => (current === null || current === uid ? null : undefined));
}

module.exports = { claimDevice, releaseDevice };
