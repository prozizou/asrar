'use client';
// Demande « Autoriser les notifications » — remplace, pour l'application web
// installée (PWA), ce que l'ancienne application Android faisait seule : être
// abonnée aux notifications 24 h/24.
//
// Pourquoi cette fenêtre et pas seulement l'invite automatique de connexion
// (lib/push.js ensurePushRegistration) : cette invite n'est présentée qu'UNE
// fois par navigateur, et le stockage est partagé entre Chrome et l'app
// installée. Un utilisateur passé par le site dans Chrome avant d'installer
// l'app (cas de toute la migration depuis l'APK) l'a déjà « consommée » : la
// permission restait « jamais demandée » et l'app installée ne recevait rien.
// Ici la demande part d'un appui (geste utilisateur), ce que les navigateurs
// exigent pour afficher l'invite de façon fiable.
//
// OBLIGATOIRE tant que l'autorisation n'est pas accordée (lib/pushGate.js) :
// la fenêtre ne se ferme pas (ni croix, ni Échap, ni appui à côté).
//   - jamais demandée → « Activer les notifications » (demande d'Android) ;
//   - refusée → le site ne peut plus redemander : marche à suivre dans les
//     réglages, puis « J'ai autorisé, continuer » (vérifié aussi au retour
//     dans l'app) ;
//   - accordée mais appareil non abonné → même demande, fermable.
import { BellRing } from 'lucide-react';
import Modal from './Modal';
import { useEffect, useLayoutEffect, useState } from 'react';
import { useAuth } from './AuthProvider';
import { getPushSubscriptionState, pushSupported, subscribeToPushReminders } from '@/lib/push';
import { isNativeApp } from '@/lib/externalWindow';
import { pushGateMode } from '@/lib/pushGate';

const HIDE_KEY = 'asrar_push_banner_hidden';
// Mise en veille de la seule proposition FERMABLE (autorisation déjà accordée).
const SNOOZE = 24 * 60 * 60 * 1000;
// Avant l'affichage (pas d'image où l'app serait utilisable) ; useEffect côté
// serveur, où il n'y a rien à bloquer.
const useBeforePaint = typeof window === 'undefined' ? useEffect : useLayoutEffect;

export default function PushPermissionBanner() {
  const { user } = useAuth() || {};
  const [state, setState] = useState(/** @type {string|null} */ (null));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [snoozed, setSnoozed] = useState(false);
  const [permission, setPermission] = useState('default');

  useBeforePaint(() => {
    if (!user || isNativeApp()) return undefined;
    // Autorisation absente : on le sait tout de suite (Notification.permission
    // est synchrone). La fenêtre s'ouvre AVANT le premier affichage de l'app,
    // sans attendre l'état de l'abonnement — sinon, après un rechargement,
    // on pouvait naviguer (ouvrir un secret…) pendant les secondes d'attente.
    if (pushSupported()) {
      let now = 'default';
      try { now = Notification.permission; } catch {}
      if (now !== 'granted') { setPermission(now); setState(now === 'denied' ? 'denied' : 'unsubscribed'); }
    }
    try {
      const at = Number(localStorage.getItem(HIDE_KEY) || 0);
      setSnoozed(at > 0 && Date.now() - at < SNOOZE);
    } catch {}
    let alive = true;
    const check = () => {
      getPushSubscriptionState().then((s) => {
        if (!alive) return;
        let now = 'default';
        try { now = Notification.permission; } catch {}
        setState(s); setPermission(now);
        // Autorisée depuis les réglages d'Android : abonner sans attendre
        // un nouvel appui (aucune invite, l'autorisation est déjà là).
        if (s === 'unsubscribed' && now === 'granted') {
          subscribeToPushReminders().then(() => { if (alive) setState('subscribed'); }).catch(() => {});
        }
      }).catch(() => {});
    };
    // Autorisation déjà accordée : laisse d'abord l'abonnement automatique de
    // la connexion se faire (silencieux), pour ne pas afficher une
    // proposition qui disparaîtrait une seconde plus tard.
    const timer = setTimeout(check, 4000);
    // Retour dans l'app après être passé par les réglages d'Android.
    const onVisible = () => { if (document.visibilityState === 'visible') check(); };
    document.addEventListener('visibilitychange', onVisible);
    return () => { alive = false; clearTimeout(timer); document.removeEventListener('visibilitychange', onVisible); };
  }, [user]);

  const mode = pushGateMode({ state, permission, snoozed });
  if (mode === 'none') return null;
  const required = mode === 'required';

  const close = () => {
    if (required) return;
    setState(null);
    try { localStorage.setItem(HIDE_KEY, String(Date.now())); } catch {}
  };

  const enable = async () => {
    const wasDenied = state === 'denied';
    setBusy(true); setError('');
    try {
      await subscribeToPushReminders();
      setState('subscribed');
    } catch (e) {
      let now = 'default';
      try { now = Notification.permission; } catch {}
      setPermission(now);
      if (now === 'denied') {
        setState('denied');
        if (wasDenied) setError('Les notifications sont toujours bloquées. Autorisez-les dans les réglages du téléphone, puis réessayez.');
      }
      // Autorisation accordée mais abonnement impossible (réseau, Mon compte) :
      // l'exigence est remplie, la fenêtre devient fermable.
      else if (now === 'granted') { setState('unsubscribed'); setError(e?.message || 'Activation impossible. Réessayez.'); }
      else setError('Autorisez les notifications pour continuer.');
    } finally { setBusy(false); }
  };

  const denied = state === 'denied';
  return (
    <Modal className="push-sheet-overlay" role="alertdialog" labelledBy="push-sheet-title" persistent={required} onClose={required ? undefined : close}>
      <section className="push-sheet">
        <span className="push-banner-icon" aria-hidden="true"><BellRing size={26} /></span>
        <h2 id="push-sheet-title">{denied ? 'Les notifications sont bloquées' : 'Autoriser les notifications'}</h2>
        <p>
          {denied
            ? 'Les notifications sont nécessaires pour utiliser ASRAR PRO : activation de votre abonnement, messages et rappels. Autorisez-les dans les réglages du téléphone :'
            : 'Les notifications sont nécessaires pour utiliser ASRAR PRO : vous recevez l’activation de votre abonnement, les messages et les rappels, même application fermée.'}
        </p>
        {denied ? (
          <ol className="push-sheet-steps">
            <li>Ouvrez les <b>Paramètres</b> du téléphone, puis <b>Applications</b>.</li>
            <li>Choisissez <b>ASRAR PRO</b> (ou <b>Chrome</b> si ASRAR PRO n’apparaît pas), puis <b>Autorisations</b> ou <b>Notifications</b>.</li>
            <li>Autorisez les <b>Notifications</b>, puis rouvrez ASRAR PRO.</li>
          </ol>
        ) : (
          <button type="button" className="push-sheet-cta" onClick={enable} disabled={busy}>{busy ? 'Activation…' : 'Activer les notifications'}</button>
        )}
        {error && <p className="push-banner-error" role="alert">{error}</p>}
        {denied && <button type="button" className="push-sheet-cta" onClick={enable} disabled={busy}>{busy ? 'Vérification…' : 'J’ai autorisé, continuer'}</button>}
        {!required && <button type="button" className="push-sheet-later" onClick={close}>Plus tard</button>}
      </section>
    </Modal>
  );
}
