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
//
// Passerelle en un appui : quand asrarpro.com (sans www) répond lui-même
// (sonde BRIDGE_PROBE_URL), un seul bouton ouvre la page relais dans le
// navigateur — l'APK ne réclame que www. Le parcours « copier l'adresse »
// reste en repli (et tant que la passerelle n'est pas en service).
import { Copy, Check, Globe, Trash2, ExternalLink } from 'lucide-react';
import Modal from './Modal';
import { useEffect, useState } from 'react';
import { isNativeApp } from '@/lib/externalWindow';
import { SHORT_ADDRESS, marketUrl, BRIDGE_PROBE_URL, BRIDGE_URL, bridgeReady } from '@/lib/pwaMigration';

export default function ApkRetiredGate() {
  const [native, setNative] = useState(false);
  const [copied, setCopied] = useState(false);
  const [copyFailed, setCopyFailed] = useState(false);

  const [bridge, setBridge] = useState(false);
  const [showManual, setShowManual] = useState(false);

  useEffect(() => { setNative(isNativeApp()); }, []);

  useEffect(() => {
    if (!native) return undefined;
    let alive = true;
    const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = setTimeout(() => ctrl?.abort(), 6000);
    fetch(BRIDGE_PROBE_URL, { cache: 'no-store', signal: ctrl?.signal })
      .then((res) => { if (alive) setBridge(bridgeReady(res.url, res.ok)); })
      .catch(() => {})
      .finally(() => clearTimeout(timer));
    return () => { alive = false; clearTimeout(timer); ctrl?.abort(); };
  }, [native]);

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
        {bridge && (
          <div className="nug-bridge">
            <a className="nug-btn nug-btn-main" href={BRIDGE_URL}>
              <ExternalLink size={18} aria-hidden="true" style={{ verticalAlign: -3 }} /> Passer à la nouvelle ASRAR PRO
            </a>
            <p className="nug-tip">Le navigateur s’ouvre : suivez les deux étapes (désinstaller celle-ci, installer la nouvelle).</p>
            {!showManual && (
              <button type="button" className="nug-link" onClick={() => setShowManual(true)}>
                Le navigateur ne s’ouvre pas ?
              </button>
            )}
          </div>
        )}
        {(!bridge || showManual) && (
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
        )}
      </div>
    </Modal>
  );
}
