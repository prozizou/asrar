'use client';
// lib/fcmNative.js — Notifications push NATIVES (FCM via Capacitor, app
// Android installée) — canal DISTINCT du Web Push VAPID (lib/push.js),
// actif UNIQUEMENT quand l'app tourne dans la coquille Capacitor
// (capacitor.config.ts) : `Capacitor.isNativePlatform()` est false sur le
// site web normal, donc rien ici ne s'exécute jamais côté navigateur — les
// imports de @capacitor/core et @capacitor/push-notifications sont
// dynamiques pour ne rien ajouter au bundle web tant que ce code n'est pas
// exécuté.
//
// Ce que ce fichier fait : crée les canaux de notification Android (une
// fois par lancement — createChannel() est un no-op silencieux si le canal
// existe déjà avec le même id, et ignoré avant Android 8 où les canaux
// n'existent pas), demande la permission (obligatoire à partir d'Android
// 13 — POST_NOTIFICATIONS, voir AndroidManifest.xml), obtient le jeton FCM
// et l'enregistre via pages/api/push-fcm-register.js (déjà en place), et
// route un tap sur notification vers l'URL cible (même champ `url` que le
// payload Web Push existant — server/notify.js envoie désormais le même
// payload aux deux canaux, voir sendFcmToUid()).
//
// Les canaux eux-mêmes (lib/pushChannels.js, PUSH_CHANNELS) sont partagés
// avec server/notify.js, qui choisit le canal à l'envoi — une seule liste,
// jamais deux qui peuvent diverger.

import { apiPost } from './api';
import { PUSH_CHANNELS } from './pushChannels';
import { auth } from './firebase';
import { shouldRegister, markRegistered } from './registrationThrottle';

// Résolution paresseuse : @capacitor/core n'est utile que dans la coquille
// native — un import statique serait sans risque ici (le paquet ne touche
// à aucune API navigateur au chargement), mais dynamique documente mieux
// l'intention et évite tout couplage accidentel avec le bundle web.
async function getCapacitor() {
  if (typeof window === 'undefined') return null;
  try {
    const { Capacitor } = await import('@capacitor/core');
    return Capacitor.isNativePlatform() ? Capacitor : null;
  } catch {
    return null;
  }
}

let _channelsCreated = false;
let _tapListening = false; // un seul écouteur, même si l'enregistrement est relancé
async function ensureChannels(PushNotifications) {
  if (_channelsCreated) return;
  _channelsCreated = true;
  await Promise.all(PUSH_CHANNELS.map((c) => PushNotifications.createChannel(c).catch(() => {})));
}

// Tap sur une notification système → navigation vers son URL cible, même
// convention que le SW Web Push (`data.url`, voir public/sw.js
// notificationclick). best-effort : jamais bloquant si la donnée est absente
// ou malformée.
function handleNotificationTap(action) {
  try {
    const url = action && action.notification && action.notification.data && action.notification.data.url;
    if (url && typeof window !== 'undefined') window.location.assign(url);
  } catch {}
}

// Infos de l'APK (AsrarNative.getInfo) : Firebase prêt, et capacité
// « Répondre depuis la notification » (APK récent uniquement).
let _nativeInfo = null;
async function nativeInfo(Capacitor) {
  try {
    if (!Capacitor.isPluginAvailable('AsrarNative')) return {};
    const { registerPlugin } = await import('@capacitor/core');
    const AsrarNative = registerPlugin('AsrarNative');
    _nativeInfo = (await AsrarNative.getInfo()) || {};
    return _nativeInfo;
  } catch {
    return {};
  }
}
async function isNativeFirebaseReady(Capacitor) {
  return !!(await nativeInfo(Capacitor)).firebaseReady;
}

/**
 * Appelée APRÈS la connexion (components/AuthProvider.js), en plus de
 * ensurePush() (Web Push) — jamais à sa place. No-op immédiat hors de la
 * coquille Capacitor. Best-effort : ne lève jamais.
 * @returns {Promise<'registered'|'skipped'|'error'>}
 */
export async function ensureNativePushRegistration() {
  const Capacitor = await getCapacitor();
  if (!Capacitor) return 'skipped';

  try {
    // GARDE ANTI-PLANTAGE : sans google-services.json dans le build,
    // PushNotifications.register() lève une exception native que Capacitor
    // relance — l'app se ferme net juste après la connexion. Le plugin local
    // AsrarNative (android/.../AsrarNativePlugin.java) dit si Firebase est
    // initialisé ; absent (APK plus ancien) ou négatif → on n'essaie pas.
    if (!(await isNativeFirebaseReady(Capacitor))) return 'skipped';

    const { PushNotifications } = await import('@capacitor/push-notifications');

    await ensureChannels(PushNotifications);

    const perm = await PushNotifications.checkPermissions();
    let granted = perm.receive === 'granted';
    if (!granted && perm.receive !== 'denied') {
      const req = await PushNotifications.requestPermissions();
      granted = req.receive === 'granted';
    }
    if (!granted) return 'skipped';

    const handles = [];
    const registered = new Promise((resolve, reject) => {
      handles.push(PushNotifications.addListener('registration', (token) => resolve(token.value)));
      handles.push(PushNotifications.addListener('registrationError', (err) => reject(new Error(err && err.error || 'Échec d’enregistrement FCM.'))));
    });
    // Écouteurs à usage unique : retirés une fois le jeton obtenu.
    registered.finally(() => handles.forEach((h) => Promise.resolve(h).then((x) => x?.remove?.()).catch(() => {}))).catch(() => {});
    if (!_tapListening) { _tapListening = true; PushNotifications.addListener('pushNotificationActionPerformed', handleNotificationTap); }

    await PushNotifications.register();
    const token = await registered;

    // Même compte + même jeton déjà enregistrés récemment : pas de requête
    // (elle partait à chaque démarrage, en concurrence avec les appels utiles).
    const uid = auth.currentUser?.uid;
    const storage = typeof localStorage !== 'undefined' ? localStorage : null;
    // La capacité fait partie de la clé : un APK mis à jour se réenregistre.
    const inlineReply = !!(_nativeInfo && _nativeInfo.inlineReply);
    const cacheKey = token + (inlineReply ? '#reply' : '');
    if (!shouldRegister(storage, 'fcm', uid, cacheKey)) return 'registered';
    await apiPost('push-fcm-register', { action: 'register', platform: Capacitor.getPlatform(), token, ...(inlineReply ? { inlineReply: true } : {}) });
    markRegistered(storage, 'fcm', uid, cacheKey);
    return 'registered';
  } catch {
    return 'error';
  }
}
