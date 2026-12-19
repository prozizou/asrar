'use client';
// Demande « Autoriser les notifications » (fenêtre au démarrage) — remplace, pour l'application web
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
// Trois cas :
//   - autorisation jamais demandée, ou accordée mais appareil non abonné →
//     bouton « Activer les notifications » (Android affiche alors sa propre
//     demande d'autorisation) ;
//   - autorisation refusée → marche à suivre pour la rétablir dans Android
//     (le site ne peut plus redemander lui-même) ;
//   - abonné / non pris en charge / ancienne app native → rien.
import { BellRing } from 'lucide-react';
import Modal from './Modal';
import { useEffect, useState } from 'react';
import { useAuth } from './AuthProvider';
import { getPushSubscriptionState, subscribeToPushReminders } from '@/lib/push';
import { isNativeApp } from '@/lib/externalWindow';

const HIDE_KEY = 'asrar_push_banner_hidden';
// Sans notifications, l'utilisateur manque activations, messages et rappels :
// la demande revient chaque jour tant qu'elle n'est pas acceptée.
const SNOOZE = 24 * 60 * 60 * 1000;

export default function PushPermissionBanner() {
  const { user } = useAuth() || {};
  const [state, setState] = useState(/** @type {string|null} */ (null));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!user || isNativeApp()) return undefined;
    let hidden = false;
    try {
      const at = Number(localStorage.getItem(HIDE_KEY) || 0);
      hidden = at > 0 && Date.now() - at < SNOOZE;
    } catch {}
    if (hidden) return undefined;
    let alive = true;
    // Laisse d'abord l'abonnement automatique de la connexion se faire
    // (autorisation déjà accordée → abonnement silencieux), pour ne pas
    // afficher une demande qui disparaîtrait une seconde plus tard.
    const timer = setTimeout(() => {
      getPushSubscriptionState().then((s) => { if (alive) setState(s); }).catch(() => {});
    }, 4000);
    return () => { alive = false; clearTimeout(timer); };
  }, [user]);

  if (state !== 'unsubscribed' && state !== 'denied') return null;

  const close = () => {
    setState(null);
    try { localStorage.setItem(HIDE_KEY, String(Date.now())); } catch {}
  };

  const enable = async () => {
    setBusy(true); setError('');
    try {
      await subscribeToPushReminders();
      setState('subscribed');
    } catch (e) {
      const permission = typeof Notification !== 'undefined' ? Notification.permission : 'default';
      if (permission === 'denied') setState('denied');
      else setError(e?.message || 'Activation impossible. Réessayez.');
    } finally { setBusy(false); }
  };

  const denied = state === 'denied';
  return (
    <Modal className="push-sheet-overlay" role="alertdialog" labelledBy="push-sheet-title" onClose={close}>
      <section className="push-sheet">
        <span className="push-banner-icon" aria-hidden="true"><BellRing size={26} /></span>
        <h2 id="push-sheet-title">{denied ? 'Les notifications sont bloquées' : 'Autoriser les notifications'}</h2>
        <p>
          {denied
            ? 'Vous ne recevez ni l’activation de votre abonnement, ni les messages, ni les rappels. Rétablissez-les dans les réglages du téléphone :'
            : 'Recevez l’activation de votre abonnement, les messages et les rappels, même lorsque l’application est fermée.'}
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
        <button type="button" className="push-sheet-later" onClick={close}>{denied ? 'J’ai compris' : 'Plus tard'}</button>
      </section>
    </Modal>
  );
}
