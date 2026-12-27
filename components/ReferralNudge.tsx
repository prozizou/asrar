'use client';
// Fenêtre « Partagez ASRAR PRO » : pousse chaque membre à partager son lien de
// parrainage sur les réseaux sociaux tant que ce lien n'a pas amené le nombre
// de filleuls d'une récompense (100 = 3 mois offerts, pages/api/referral.js
// → `nudge`, `goal`). L'administration ne la voit jamais.
//  • S'ouvre à chaque ouverture de l'app (après quelques secondes), puis
//    revient toutes les 10 minutes d'utilisation.
//  • « Plus tard » n'apparaît qu'après un compte à rebours de 10 secondes ;
//    pas de fermeture avant (bouton retour Android compris).
//  • Jamais par-dessus une autre fenêtre ouverte, ni sur la page Parrainage.
import { useCallback, useEffect, useRef, useState } from 'react';
import { usePathname } from 'next/navigation';
import { Gift, MessageCircle, Send, Share2, Copy } from 'lucide-react';
import ModalJs from './Modal';
import { me as referralMe, copy } from '@/lib/share';
import { socialShareLinks } from '@/lib/socialShare';
import { handleExternalLinkClick } from '@/lib/externalWindow';

// Modal.js (JS) : paramètres optionnels non typés.
const Modal = ModalJs as unknown as (props: Record<string, unknown>) => JSX.Element | null;

const FIRST_DELAY_MS = 8_000;
const EVERY_MS = 10 * 60_000;
const COUNTDOWN_S = 10;
const MESSAGE = 'Assalamou aleykoum 🌙 Découvre ASRAR PRO : secrets mystiques, bibliothèque Almaqtab, géomancie et numérologie';

type Info = { link: string; invited: number; goal: number; rewardDays: number; nudge: boolean };

function NetworkIcon({ id }: { id: string }) {
  if (id === 'whatsapp') return <MessageCircle size={22} aria-hidden="true" />;
  if (id === 'telegram') return <Send size={20} aria-hidden="true" />;
  return <span className="rn-glyph" aria-hidden="true">{id === 'facebook' ? 'f' : '𝕏'}</span>;
}

export default function ReferralNudge() {
  const pathname = usePathname() || '';
  const [info, setInfo] = useState<Info | null>(null);
  const [left, setLeft] = useState(COUNTDOWN_S);
  const closedAt = useRef(0);
  const off = useRef(false); // objectif atteint ou administration : plus jamais
  const busy = useRef(false);
  const blocked = pathname.startsWith('/parrainage');
  const blockedRef = useRef(blocked);
  blockedRef.current = blocked;

  const tryOpen = useCallback(async () => {
    if (off.current || busy.current || blockedRef.current) return;
    if (document.visibilityState !== 'visible' || document.querySelector('dialog[open]')) return;
    busy.current = true;
    try {
      const d = await referralMe(true);
      if (!d?.nudge) { off.current = true; return; }
      if (blockedRef.current || document.querySelector('dialog[open]')) return;
      setLeft(COUNTDOWN_S);
      setInfo({ link: d.link, invited: Number(d.invited) || 0, goal: Number(d.goal) || 100, rewardDays: Number(d.rewardDays) || 90, nudge: true });
    } catch { /* hors ligne : nouvel essai plus tard */ } finally { busy.current = false; }
  }, []);

  // Ouverture de l'app, puis toutes les 10 minutes (temps passé à l'écran).
  useEffect(() => {
    const first = setTimeout(tryOpen, FIRST_DELAY_MS);
    const tick = setInterval(() => {
      if (closedAt.current && Date.now() - closedAt.current >= EVERY_MS) tryOpen();
    }, 30_000);
    return () => { clearTimeout(first); clearInterval(tick); };
  }, [tryOpen]);

  const open = !!info && !blocked;
  useEffect(() => {
    if (!open || left <= 0) return undefined;
    const t = setTimeout(() => setLeft((n) => n - 1), 1000);
    return () => clearTimeout(t);
  }, [open, left]);

  const close = () => { closedAt.current = Date.now(); setInfo(null); };
  if (!open || !info) return null;
  const pct = Math.min(100, Math.round((info.invited / info.goal) * 100));
  const rest = Math.max(0, info.goal - info.invited);
  const months = Math.round(info.rewardDays / 30);
  const shareOther = async () => {
    try {
      if (navigator.share) await navigator.share({ title: 'ASRAR PRO', text: MESSAGE + '\n', url: info.link });
      else await copy(info.link);
    } catch (e: any) { if (e?.name !== 'AbortError') copy(info.link); }
  };

  return (
    <Modal className="push-sheet-overlay" role="alertdialog" labelledBy="rn-title" persistent={left > 0} onClose={left > 0 ? undefined : close}>
      <section className="push-sheet rn-sheet">
        <span className="push-banner-icon" aria-hidden="true"><Gift size={26} /></span>
        <h2 id="rn-title">Partagez ASRAR PRO</h2>
        <p>Invitez <b>{info.goal} personnes</b> avec votre lien : <b>{months} mois d’abonnement offerts</b>. Chaque nouvelle personne qui s’inscrit compte.</p>
        <div className="rn-progress" role="progressbar" aria-label="Personnes invitées" aria-valuemin={0} aria-valuemax={info.goal} aria-valuenow={info.invited}>
          <span style={{ width: Math.max(2, pct) + '%' }} />
        </div>
        <p className="rn-count"><b>{info.invited} / {info.goal}</b> · encore {rest} personne{rest > 1 ? 's' : ''}</p>
        <div className="rn-nets" role="group" aria-label="Partager sur les réseaux sociaux">
          {socialShareLinks(info.link, MESSAGE).map((n) => (
            <a key={n.id} className={'rn-net rn-net-' + n.id} href={n.href} target="_blank" rel="noopener noreferrer"
              onClick={(e) => handleExternalLinkClick(e, n.href)}>
              <span className="rn-net-icon"><NetworkIcon id={n.id} /></span>
              <span>{n.label}</span>
            </a>
          ))}
        </div>
        <div className="rn-actions">
          <button type="button" className="push-sheet-cta rn-other" onClick={shareOther}><Share2 size={17} aria-hidden="true" /> Autres applications</button>
          <button type="button" className="rn-copy" onClick={() => copy(info.link)}><Copy size={17} aria-hidden="true" /> Copier le lien</button>
        </div>
        <button type="button" className="push-sheet-later" onClick={close} disabled={left > 0} aria-live="off">
          {left > 0 ? `Plus tard (${left})` : 'Plus tard'}
        </button>
      </section>
    </Modal>
  );
}
