'use client';
// Bandeau « Recevoir les notifications » — remplace, pour l'application web
// installée (PWA), ce que l'ancienne application Android faisait seule : être
// abonnée aux notifications 24 h/24.
//
// Pourquoi un bandeau et pas seulement l'invite automatique de connexion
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
//     bouton « Activer » ;
//   - autorisation refusée → marche à suivre pour la rétablir dans Android
//     (le site ne peut plus redemander lui-même) ;
//   - abonné / non pris en charge / ancienne app native → rien.
import { BellRing, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useAuth } from './AuthProvider';
import { getPushSubscriptionState, subscribeToPushReminders } from '@/lib/push';
import { isNativeApp } from '@/lib/externalWindow';

const HIDE_KEY = 'asrar_push_banner_hidden';
// Mise en veille courte : sans notifications, l'utilisateur manque les
// activations, messages et rappels — on repropose au bout de trois jours.
const SNOOZE = 3 * 24 * 60 * 60 * 1000;

export default function PushPermissionBanner() {
  const { user } = useAuth() || {};
  const [state, setState] = useState(/** @type {string|null} */ (null));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [showSteps, setShowSteps] = useState(false);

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
    // afficher un bandeau qui disparaîtrait une seconde plus tard.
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
    <div className="install-banner push-banner" role="region" aria-label="Notifications">
      <div className="install-banner-row">
        <span className="push-banner-icon" aria-hidden="true"><BellRing size={22} /></span>
        <div className="install-banner-text">
          <div className="install-banner-title">{denied ? 'Notifications bloquées' : 'Recevoir les notifications'}</div>
          <div className="install-banner-sub">
            {denied ? 'Vous ne recevez ni activations, ni messages, ni rappels.' : 'Activations, messages et rappels, même application fermée.'}
          </div>
        </div>
        {denied
          ? <button type="button" className="install-banner-cta" onClick={() => setShowSteps((v) => !v)} aria-expanded={showSteps}>Rétablir</button>
          : <button type="button" className="install-banner-cta" onClick={enable} disabled={busy}>{busy ? 'Activation…' : 'Activer'}</button>}
        <button type="button" className="install-banner-close" onClick={close} aria-label="Masquer pour le moment">
          <X size={20} strokeWidth={2.2} aria-hidden="true" />
        </button>
      </div>
      {error && <p className="push-banner-error" role="alert">{error}</p>}
      {denied && showSteps && (
        <div className="install-banner-steps">
          <div className="install-step"><span className="install-step-num">1</span>
            <span>Ouvrez les <b>Paramètres</b> du téléphone, puis <b>Applications</b>.</span></div>
          <div className="install-step"><span className="install-step-num">2</span>
            <span>Choisissez <b>ASRAR PRO</b> (ou <b>Chrome</b> si ASRAR PRO n’apparaît pas), puis <b>Notifications</b>.</span></div>
          <div className="install-step"><span className="install-step-num">3</span>
            <span>Activez <b>Autoriser les notifications</b>, puis rouvrez ASRAR PRO.</span></div>
          <div className="install-step"><span className="install-step-num">i</span>
            <span>Depuis Chrome : menu <b>⋮</b> → <b>Paramètres</b> → <b>Paramètres des sites</b> → <b>Notifications</b> → <b>asrarpro.com</b> → <b>Autoriser</b>.</span></div>
        </div>
      )}
    </div>
  );
}
