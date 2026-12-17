'use client';
// Fin de l'application Android (APK) : ASRAR PRO continue uniquement sur le
// site, installable comme application (PWA) sur Android, iPhone et ordinateur.
//
// Les APK déjà installés chargent ce site (capacitor.config.ts, server.url) :
// ils affichent ici un écran non fermable, parcours enchaîné
// (lib/pwaMigration.js) :
//   1. installer la nouvelle application : copier l'adresse et la coller
//      dans Chrome. Aucun lien ne peut être ouvert d'ici : tant que l'APK est
//      installé, Android lui renvoie tout lien www.asrarpro.com ;
//   2. désinstaller cet APK (fiche Play Store, bouton « Désinstaller ») ;
//   3. ouvrir ASRAR PRO depuis l'écran d'accueil.
import { Copy, Check, Globe, Trash2 } from 'lucide-react';
import Modal from './Modal';
import { useEffect, useState } from 'react';
import { isNativeApp } from '@/lib/externalWindow';
import { SHORT_ADDRESS, marketUrl } from '@/lib/pwaMigration';

export default function ApkRetiredGate() {
  const [native, setNative] = useState(false);
  const [copied, setCopied] = useState(false);
  const [copyFailed, setCopyFailed] = useState(false);

  useEffect(() => { setNative(isNativeApp()); }, []);

  if (!native) return null;

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(SHORT_ADDRESS);
      setCopied(true);
    } catch {
      setCopyFailed(true); // adresse affichée en clair : à taper
    }
  };

  return (
    <Modal className="nug-overlay" role="alertdialog" labelledBy="nug-title">
      <div className="nug-box">
        <div className="nug-icon" aria-hidden="true"><Globe size={40} strokeWidth={1.8} /></div>
        <h2 id="nug-title">ASRAR PRO passe sur le Web</h2>
        <p>
          Cette application Android n&apos;est plus disponible. La nouvelle ASRAR PRO garde le même compte, les mêmes
          contenus et vos abonnements.
        </p>
        <ol className="nug-steps">
          <li>
            <b>Installer la nouvelle application</b> : copiez l&apos;adresse, ouvrez <b>Chrome</b> et collez-la dans
            la barre d&apos;adresse. La page vous guide.
            <span className="nug-address">{SHORT_ADDRESS}</span>
            <button type="button" className="nug-btn" onClick={copy}>
              {copied
                ? <><Check size={16} aria-hidden="true" style={{ verticalAlign: -3 }} /> Adresse copiée : ouvrez Chrome</>
                : <><Copy size={16} aria-hidden="true" style={{ verticalAlign: -3 }} /> Étape 1 : copier l’adresse</>}
            </button>
            {copyFailed && <span className="nug-tip" role="alert">Copie impossible : tapez l&apos;adresse ci-dessus dans Chrome.</span>}
          </li>
          <li>
            <b>Désinstaller cette ancienne application</b>, une fois la nouvelle installée.
            <a className="nug-btn nug-btn-ghost" href={marketUrl()}>
              <Trash2 size={16} aria-hidden="true" style={{ verticalAlign: -3 }} /> Étape 2 : désinstaller
            </a>
            <span className="nug-tip">Le Play Store s&apos;ouvre : appuyez sur <b>Désinstaller</b>. Sinon : appui long sur
              l&apos;icône de cette application, puis Désinstaller.</span>
          </li>
          <li><b>Ouvrir ASRAR PRO</b> depuis l&apos;écran d&apos;accueil et vous connecter.</li>
        </ol>
      </div>
    </Modal>
  );
}
