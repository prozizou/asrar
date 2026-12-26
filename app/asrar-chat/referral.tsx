'use client';
// Partage du lien d'invitation personnel (parrainage) : lien du groupe suivi
// du pseudonyme du parrain, partage par le téléphone ou copie, progression
// vers la récompense, et feuille « Partager mon lien » ouverte depuis le
// bandeau « Premium offert » (réseaux sociaux).
import { useEffect, useRef, useState } from 'react';
import { Gift, Copy, Share2, MessageCircle, Send, Check, Megaphone, Users, Lock } from 'lucide-react';
import { ac } from '@/lib/asrarChat/client';
import { handleExternalLinkClick } from '@/lib/externalWindow';
import { useAc } from './context';
import { Avatar, Loading, Sheet } from './ui';

export function inviteUrl(code: string, ref?: string) {
  return `${window.location.origin}/asrar-chat?join=${encodeURIComponent(code)}${ref ? '&par=' + encodeURIComponent(ref) : ''}`;
}

/** Partage (feuille du téléphone) ou copie du lien ; vrai si le lien est parti. */
export async function shareInviteLink(url: string, title: string, mode: 'share' | 'copy', notify: (m: string, t?: any) => void) {
  if (mode === 'share' && typeof navigator.share === 'function') {
    try { await navigator.share({ title, text: `Rejoignez « ${title} » sur ASRAR PRO`, url }); return true; }
    catch (e: any) { if (e?.name === 'AbortError') return false; }
  }
  try { await navigator.clipboard.writeText(url); notify('Lien d’invitation copié.', 'success'); return true; }
  catch { window.prompt('Copiez le lien d’invitation :', url); return true; }
}

// Avantage du partage : 3 mois de Premium toutes les 100 personnes amenées
// (tous groupes confondus), avec la progression vers la prochaine récompense.
export function RewardCard({ reward }: { reward: { every: number; days: number; people: number; rewards: number; toNext: number } }) {
  const months = Math.round(reward.days / 30);
  const done = reward.every - reward.toNext;
  return (
    <section className="ac-reward" aria-label="Récompense de parrainage">
      <h3><Gift size={18} aria-hidden="true" /> {months} mois de Premium offerts</h3>
      <p>Partagez votre lien : dès que <strong>{reward.every} personnes</strong> rejoignent un groupe grâce à votre lien, vous recevez <strong>{months} mois de Premium</strong>, automatiquement. Et ça recommence à chaque nouvelle tranche de {reward.every} !</p>
      <div className="ac-reward-bar" role="progressbar" aria-label="Progression vers la prochaine récompense" aria-valuemin={0} aria-valuemax={reward.every} aria-valuenow={done}>
        <span style={{ width: `${(done / reward.every) * 100}%` }} />
      </div>
      <p className="ac-reward-count"><strong>{done} / {reward.every}</strong> · encore {plural(reward.toNext, 'personne')} avant votre récompense</p>
      {reward.rewards > 0 && <p className="ac-reward-won">Déjà gagné : {reward.rewards} × {months} mois de Premium ({plural(reward.people, 'personne')} amenée{reward.people > 1 ? 's' : ''})</p>}
      <p className="ac-hint">Chaque personne compte une seule fois, tous groupes confondus.</p>
    </section>
  );
}

export const plural = (n: number, word: string) => `${n} ${word}${n > 1 ? 's' : ''}`;

type ShareGroup = { id: string; type: string; title: string; photo: string; visibility: string; membersCount: number; inviteCode: string };

/** Adresses de partage des réseaux sociaux (texte + lien). */
export function socialShareLinks(url: string, title: string) {
  const text = `Rejoignez « ${title} » sur ASRAR PRO`;
  const e = encodeURIComponent;
  return [
    { id: 'whatsapp', label: 'WhatsApp', href: `https://api.whatsapp.com/send?text=${e(text + ' : ' + url)}` },
    { id: 'facebook', label: 'Facebook', href: `https://www.facebook.com/sharer/sharer.php?u=${e(url)}` },
    { id: 'telegram', label: 'Telegram', href: `https://t.me/share/url?url=${e(url)}&text=${e(text)}` },
    { id: 'x', label: 'X (Twitter)', href: `https://twitter.com/intent/tweet?text=${e(text)}&url=${e(url)}` },
  ];
}

function NetworkIcon({ id }: { id: string }) {
  if (id === 'whatsapp') return <MessageCircle size={22} aria-hidden="true" />;
  if (id === 'telegram') return <Send size={20} aria-hidden="true" />;
  return <span className="ac-net-glyph" aria-hidden="true">{id === 'facebook' ? 'f' : '𝕏'}</span>;
}

// Feuille ouverte par le bandeau « Premium offert » : choisir un groupe, puis
// partager son lien personnel sur un réseau social (chaque partage compte).
export function ReferralShareSheet({ onClose, onCreateGroup }: { onClose: () => void; onCreateGroup: () => void }) {
  const { notify } = useAc();
  const [data, setData] = useState<{ ref: string; reward: any; groups: ShareGroup[] } | null>(null);
  const [cid, setCid] = useState('');
  // Chargé une seule fois à l'ouverture (la liste parente se rafraîchit en fond).
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    ac('invites.mine')
      .then((r) => { setData(r); setCid(r.groups[0]?.id || ''); })
      .catch((e) => { notify(e.message, 'error'); closeRef.current(); });
  }, [notify]);
  const group = data?.groups.find((g) => g.id === cid) || null;
  const url = group ? inviteUrl(group.inviteCode, data?.ref) : '';
  // Partage effectif : compté pour le parrain (Inviter · parrainages).
  const counted = () => { if (group) ac('conv.shared', { cid: group.id }).catch(() => {}); };
  const share = async (mode: 'share' | 'copy') => {
    if (group && (await shareInviteLink(url, group.title, mode, notify))) counted();
  };
  return (
    <Sheet title="Partager mon lien" onClose={onClose}>
      {!data ? <Loading /> : (
        <div className="ac-refshare">
          <RewardCard reward={data.reward} />
          {data.groups.length === 0 ? (
            <div className="ac-refshare-empty">
              <p>Aucun groupe à partager pour l’instant. Créez un groupe public : tout le monde pourra le rejoindre avec votre lien.</p>
              <button type="button" className="ac-btn filled" onClick={onCreateGroup}>Créer un groupe</button>
            </div>
          ) : (
            <>
              {data.groups.length > 1 && (
                <fieldset className="ac-refshare-groups">
                  <legend>Groupe à partager</legend>
                  {data.groups.map((g) => (
                    <label key={g.id} className={'ac-refshare-group' + (g.id === cid ? ' on' : '')}>
                      <input type="radio" name="refshare-group" value={g.id} checked={g.id === cid} onChange={() => setCid(g.id)} />
                      <Avatar name={g.title} photo={g.photo} seed={g.id} size={34} />
                      <span className="ac-row-main">
                        <span className="ac-row-title">{g.type === 'channel' && <Megaphone size={13} aria-hidden="true" />}{g.visibility !== 'public' && <Lock size={12} aria-hidden="true" />}{g.title}</span>
                        <span className="ac-row-sub"><Users size={12} aria-hidden="true" /> {plural(g.membersCount, g.type === 'channel' ? 'abonné' : 'membre')}</span>
                      </span>
                      {g.id === cid && <Check size={18} className="ac-refshare-check" aria-hidden="true" />}
                    </label>
                  ))}
                </fieldset>
              )}
              <p className="ac-hint">Votre lien personnel{group ? <> pour <strong>{group.title}</strong></> : null} : chaque personne qui rejoint grâce à lui vous rapproche de votre Premium offert.</p>
              <code className="ac-refshare-url">{url}</code>
              <div className="ac-refshare-nets" role="group" aria-label="Partager sur les réseaux sociaux">
                {socialShareLinks(url, group?.title || '').map((n) => (
                  <a key={n.id} className={'ac-net ac-net-' + n.id} href={n.href} target="_blank" rel="noopener noreferrer"
                    onClick={(e) => { counted(); handleExternalLinkClick(e, n.href); }}>
                    <span className="ac-net-icon"><NetworkIcon id={n.id} /></span>
                    <span>{n.label}</span>
                  </a>
                ))}
              </div>
              <div className="ac-row-actions">
                <button type="button" className="ac-btn filled" onClick={() => share('share')}><Share2 size={16} aria-hidden="true" /> Autres applications</button>
                <button type="button" className="ac-btn tonal" onClick={() => share('copy')}><Copy size={16} aria-hidden="true" /> Copier</button>
              </div>
            </>
          )}
        </div>
      )}
    </Sheet>
  );
}
