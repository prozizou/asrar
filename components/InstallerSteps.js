'use client';
// Parcours d'installation enchaîné (app/decouvrir/installer), ouvert dans
// Chrome depuis l'ancienne application Android (components/ApkRetiredGate.js)
// ou depuis le site :
//   1. installer l'application Web (PWA) ;
//   2. désinstaller l'ancienne application Android (Android seulement) ;
//   3. confirmation : ASRAR PRO est installée sur le téléphone.
// La progression est gardée dans ce navigateur (localStorage).
import Link from 'next/link';
import { Check, Download, Share, SquarePlus, Trash2, Smartphone } from 'lucide-react';
import { useEffect, useState } from 'react';
import { isStandalone, isIOS, getInstallState, subscribeInstallState, promptInstall } from '@/lib/installPrompt';
import { INSTALLER_PATH, apkCheckIntent, currentStep, isAndroidUa, playStoreUninstallIntent } from '@/lib/pwaMigration';

const INSTALLED_KEY = 'asrar_pwa_installed';
const APK_REMOVED_KEY = 'asrar_apk_removed';

const read = (key) => { try { return localStorage.getItem(key) === '1'; } catch { return false; } };
const remember = (key) => { try { localStorage.setItem(key, '1'); } catch {} };

export default function InstallerSteps() {
  const [ready, setReady] = useState(false);
  const [env, setEnv] = useState({ android: false, ios: false, standalone: false });
  const [install, setInstall] = useState(getInstallState);
  const [installed, setInstalled] = useState(false);
  const [apkRemoved, setApkRemoved] = useState(false);

  useEffect(() => {
    const standalone = isStandalone();
    setEnv({ android: isAndroidUa(navigator.userAgent), ios: isIOS(), standalone });
    if (new URLSearchParams(window.location.search).get('apk') === 'supprimee') remember(APK_REMOVED_KEY);
    setApkRemoved(read(APK_REMOVED_KEY));
    setInstalled(standalone || read(INSTALLED_KEY));
    // Application Web déjà installée (manifest.json, related_applications).
    const nav = /** @type {any} */ (navigator);
    nav.getInstalledRelatedApps?.().then((apps) => {
      if (apps && apps.length) { remember(INSTALLED_KEY); setInstalled(true); }
    }).catch(() => {});
    setReady(true);
    return subscribeInstallState(() => {
      const state = getInstallState();
      setInstall(state);
      if (state.installed) { remember(INSTALLED_KEY); setInstalled(true); }
    });
  }, []);

  const markInstalled = () => { remember(INSTALLED_KEY); setInstalled(true); };
  const step = currentStep({ installed, apkRemoved, android: env.android });
  const checkUrl = typeof window === 'undefined' ? '' : apkCheckIntent(window.location.origin + INSTALLER_PATH + '?apk=supprimee');

  if (!ready) return null;

  return (
    <ol className="inst-steps">
      <Step n={1} title="Installer ASRAR PRO" state={step > 1 ? 'done' : 'active'} doneText="Application installée.">
        {install.canInstall ? (
          <>
            <p>Un appui suffit : ASRAR PRO s’ajoute à votre écran d’accueil, comme une application.</p>
            <button type="button" className="pub-button inst-button" onClick={promptInstall}>
              <Download size={18} aria-hidden="true" /> Installer ASRAR PRO
            </button>
          </>
        ) : env.ios ? (
          <>
            <p>Dans <b>Safari</b> : appuyez sur <b>Partager</b> <Share size={16} aria-hidden="true" className="inst-ico" />,
              puis <b>« Sur l’écran d’accueil »</b> <SquarePlus size={16} aria-hidden="true" className="inst-ico" />.</p>
            <button type="button" className="pub-button inst-button" onClick={markInstalled}>C’est fait</button>
          </>
        ) : (
          <>
            <p>Dans <b>Chrome</b> : menu <b>⋮</b> en haut à droite, puis <b>« Installer l’application »</b>
              {' '}(ou « Ajouter à l’écran d’accueil »).</p>
            <button type="button" className="pub-button inst-button" onClick={markInstalled}>C’est fait</button>
          </>
        )}
      </Step>

      {env.android && (
        <Step n={2} title="Désinstaller l’ancienne application" state={step > 2 ? 'done' : step === 2 ? 'active' : 'todo'}
          doneText="Ancienne application désinstallée.">
          <p>Appuyez sur <b>Désinstaller</b> ci-dessous : le Play Store s’ouvre sur l’ancienne application,
            appuyez encore sur <b>Désinstaller</b> pour confirmer, puis revenez ici.</p>
          <a className="pub-button inst-button" href={playStoreUninstallIntent()}>
            <Trash2 size={18} aria-hidden="true" /> Désinstaller l’ancienne application
          </a>
          <p className="inst-note">Sinon : sur l’écran d’accueil, appui long sur l’<b>ancienne</b> icône ASRAR PRO
            (celle qui affiche « ASRAR PRO passe sur le Web »), puis <b>Désinstaller</b>.</p>
          <a className="pub-button pub-button-ghost inst-button" href={checkUrl}>
            <Check size={18} aria-hidden="true" /> C’est fait, vérifier
          </a>
          <p className="inst-note">Si l’ancienne application s’ouvre, elle est encore installée : désinstallez-la, puis revenez ici.</p>
        </Step>
      )}

      <Step n={env.android ? 3 : 2} title="C’est prêt" state={step === 3 ? 'active' : 'todo'}>
        <p className="inst-success" role="status">
          <Check size={20} aria-hidden="true" /> ASRAR PRO est installée sur votre {env.android || env.ios ? 'téléphone' : 'appareil'}.
        </p>
        {env.standalone ? (
          <Link className="pub-button inst-button" href="/">Continuer</Link>
        ) : (
          <p><Smartphone size={16} aria-hidden="true" className="inst-ico" /> Ouvrez-la depuis votre écran d’accueil (icône
            {' '}<b>ASRAR PRO</b>) et connectez-vous avec le même compte : vos contenus et abonnements vous attendent.</p>
        )}
      </Step>
    </ol>
  );
}

function Step({ n, title, state, doneText = '', children }) {
  return (
    <li className={'inst-step is-' + state} aria-current={state === 'active' ? 'step' : undefined}>
      <div className="inst-head">
        <span className="inst-num" aria-hidden="true">{state === 'done' ? <Check size={16} /> : n}</span>
        <h2>Étape {n} : {title}</h2>
      </div>
      {state === 'active' && <div className="inst-body">{children}</div>}
      {state === 'done' && doneText && <p className="inst-done">{doneText}</p>}
    </li>
  );
}
