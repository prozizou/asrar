'use client';
// Fin de l'application Android (APK) : ASRAR PRO continue uniquement sur le
// site, installable comme application (PWA) sur Android, iPhone et ordinateur.
//
// Les APK déjà installés chargent ce site (capacitor.config.ts, server.url) :
// ils affichent ici un écran non fermable qui lance le parcours enchaîné
// (lib/pwaMigration.js) : 1. installer l'application Web dans Chrome
// (page app/decouvrir/installer), 2. désinstaller cet APK, 3. confirmation.
import { Copy, Check, Globe } from 'lucide-react';
import Modal from './Modal';
import { useEffect, useRef, useState } from 'react';
import { isNativeApp } from '@/lib/externalWindow';
import { INSTALLER_PATH, chromeUrl } from '@/lib/pwaMigration';

const SITE = 'www.asrarpro.com';

export default function ApkRetiredGate() {
  const [native, setNative] = useState(false);
  const [chromeMissing, setChromeMissing] = useState(false);
  const [copied, setCopied] = useState(false);
  const timer = useRef(0);

  useEffect(() => {
    setNative(isNativeApp());
    return () => clearTimeout(timer.current);
  }, []);

  if (!native) return null;

  // Chrome absent ou refusé : la page reste visible → instructions manuelles.
  const openChrome = () => {
    clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      if (document.visibilityState === 'visible') setChromeMissing(true);
    }, 2500);
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText('https://' + SITE + INSTALLER_PATH);
      setCopied(true);
    } catch { /* adresse affichée en clair : recopie manuelle possible */ }
  };

  return (
    <Modal className="nug-overlay" role="alertdialog" labelledBy="nug-title">
      <div className="nug-box">
        <div className="nug-icon" aria-hidden="true"><Globe size={40} strokeWidth={1.8} /></div>
        <h2 id="nug-title">ASRAR PRO passe sur le Web</h2>
        <p>
          Cette application Android n&apos;est plus disponible. La nouvelle ASRAR PRO s&apos;installe en un appui,
          avec le même compte, les mêmes contenus et vos abonnements.
        </p>
        <ol className="nug-steps">
          <li><b>Installer la nouvelle application</b> : Chrome s&apos;ouvre et vous guide.</li>
          <li><b>Désinstaller cette ancienne application</b> : appui long sur son icône, puis Désinstaller.</li>
          <li><b>Ouvrir ASRAR PRO</b> depuis l&apos;écran d&apos;accueil et vous connecter.</li>
        </ol>
        <a className="nug-btn" href={chromeUrl()} onClick={openChrome}>Étape 1 : installer dans Chrome</a>
        {chromeMissing && (
          <div className="nug-fallback" role="alert">
            <p>Chrome ne s&apos;est pas ouvert ? Ouvrez votre navigateur et allez sur <b>{SITE}{INSTALLER_PATH}</b>.</p>
            <button type="button" className="nug-btn nug-btn-ghost" onClick={copy}>
              {copied
                ? <><Check size={16} aria-hidden="true" style={{ verticalAlign: -3 }} /> Adresse copiée</>
                : <><Copy size={16} aria-hidden="true" style={{ verticalAlign: -3 }} /> Copier l&apos;adresse</>}
            </button>
          </div>
        )}
      </div>
    </Modal>
  );
}
