'use client';
// Page relais de la passerelle APK (app/decouvrir/passer-au-web), ouverte en
// un appui depuis l'ancienne application (components/ApkRetiredGate.js) sur
// asrarpro.com — l'adresse que l'APK ne réclame pas, donc dans le navigateur.
//   1. désinstaller l'APK (Play Store) : tant qu'il est là, Android lui
//      renverrait le lien de l'étape 2 ;
//   2. ouvrir www.asrarpro.com/installer, qui installe la nouvelle application.
import { ArrowRight, Check, Trash2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { INSTALLER_URL, isAndroidUa, playStoreUninstallIntent } from '@/lib/pwaMigration';

const UNINSTALL_TAPPED_KEY = 'asrar_bridge_uninstall_tapped';

export default function ApkBridgeSteps() {
  const [android, setAndroid] = useState(true);
  const [tapped, setTapped] = useState(false);

  useEffect(() => {
    setAndroid(isAndroidUa(navigator.userAgent));
    try { setTapped(localStorage.getItem(UNINSTALL_TAPPED_KEY) === '1'); } catch {}
  }, []);

  const onUninstall = () => {
    setTapped(true);
    try { localStorage.setItem(UNINSTALL_TAPPED_KEY, '1'); } catch {}
  };

  const next = INSTALLER_URL + '?apk=supprimee';

  if (!android) {
    return (
      <p>
        <a className="pub-button inst-button" href={INSTALLER_URL}>
          Installer ASRAR PRO <ArrowRight size={18} aria-hidden="true" />
        </a>
      </p>
    );
  }

  return (
    <ol className="inst-steps">
      <li className={'inst-step ' + (tapped ? 'is-done' : 'is-active')}>
        <div className="inst-head">
          <span className="inst-num" aria-hidden="true">{tapped ? <Check size={16} /> : 1}</span>
          <h2>Désinstaller l’ancienne application</h2>
        </div>
        <p>Le Play Store s’ouvre sur l’ancienne ASRAR PRO : appuyez sur <b>Désinstaller</b>, puis revenez ici.</p>
        <a className="pub-button inst-button" href={playStoreUninstallIntent()} onClick={onUninstall}>
          <Trash2 size={18} aria-hidden="true" /> Désinstaller l’ancienne application
        </a>
        <p className="inst-note">
          Le Play Store ne s’ouvre pas ? Appui long sur l’icône de l’ancienne ASRAR PRO, puis <b>Désinstaller</b>.
        </p>
      </li>
      <li className={'inst-step ' + (tapped ? 'is-active' : '')}>
        <div className="inst-head">
          <span className="inst-num" aria-hidden="true">2</span>
          <h2>Installer la nouvelle ASRAR PRO</h2>
        </div>
        <p>Même compte, mêmes contenus, mêmes abonnements.</p>
        <a className="pub-button inst-button" href={next}>
          Installer la nouvelle ASRAR PRO <ArrowRight size={18} aria-hidden="true" />
        </a>
        <p className="inst-note">
          Si l’ancienne application s’ouvre à la place, c’est qu’elle est encore installée : faites d’abord l’étape 1.
        </p>
      </li>
    </ol>
  );
}
