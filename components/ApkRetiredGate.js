'use client';
// Fin de l'application Android (APK) : ASRAR PRO continue uniquement sur le
// site, installable comme application (PWA) sur Android, iPhone et ordinateur.
//
// Les APK déjà installés chargent ce site (capacitor.config.ts, server.url) :
// ils affichent ici un écran non fermable qui explique comment passer à la
// version Web — même compte, mêmes contenus et abonnements.
//
// Ordre des étapes : désinstaller D'ABORD. Tant que l'APK est installé, les
// liens www.asrarpro.com (App Links vérifiés, AndroidManifest.xml) rouvrent
// l'APK au lieu du navigateur.
import { Check, Copy, Globe } from 'lucide-react';
import Modal from './Modal';
import { useEffect, useState } from 'react';
import { isNativeApp } from '@/lib/externalWindow';

const SITE = 'www.asrarpro.com';

export default function ApkRetiredGate() {
  const [native, setNative] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => { setNative(isNativeApp()); }, []);

  if (!native) return null;

  const copy = async () => {
    try {
      await navigator.clipboard.writeText('https://' + SITE);
      setCopied(true);
    } catch { /* adresse affichée en clair : recopie manuelle possible */ }
  };

  return (
    <Modal className="nug-overlay" role="alertdialog" labelledBy="nug-title">
      <div className="nug-box">
        <div className="nug-icon" aria-hidden="true"><Globe size={40} strokeWidth={1.8} /></div>
        <h2 id="nug-title">ASRAR PRO passe sur le Web</h2>
        <p>
          Cette application Android n&apos;est plus disponible. ASRAR PRO continue sur <b>{SITE}</b>, à installer
          sur votre écran d&apos;accueil, avec le même compte, les mêmes contenus et vos abonnements.
        </p>
        <ol className="nug-steps">
          <li>Désinstallez cette application : appui long sur l&apos;icône ASRAR PRO, puis <b>Désinstaller</b>.</li>
          <li>Ouvrez <b>Chrome</b> et allez sur <b>{SITE}</b>.</li>
          <li>Menu <b>⋮</b>, puis <b>Installer l&apos;application</b> (ou « Ajouter à l&apos;écran d&apos;accueil »).</li>
          <li>Connectez-vous avec le même compte.</li>
        </ol>
        <button type="button" className="nug-btn" onClick={copy}>
          {copied
            ? <><Check size={16} aria-hidden="true" style={{ verticalAlign: -3 }} /> Adresse copiée</>
            : <><Copy size={16} aria-hidden="true" style={{ verticalAlign: -3 }} /> Copier l&apos;adresse du site</>}
        </button>
      </div>
    </Modal>
  );
}
