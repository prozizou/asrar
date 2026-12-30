'use client';
// « Partager » un message hors de l'application : le fichier (vocal, photo,
// vidéo, document) part avec un texte et un lien vers ASRAR PRO — lien
// d'invitation personnel au groupe quand le membre peut inviter (partage
// compté pour son parrainage), sinon son lien de parrainage général.
//
// Le fichier et le lien sont préparés à l'ouverture : le bouton « Partager… »
// appelle ensuite la feuille du téléphone tout de suite (un navigateur refuse
// un partage lancé trop longtemps après le toucher).
import { useEffect, useMemo, useRef, useState } from 'react';
import { Copy, FileText, Image as ImageIcon, Loader2, Mic, Share2, Video } from 'lucide-react';
import { ac } from '@/lib/asrarChat/client';
import { link as referralLink } from '@/lib/share';
import { readMedia, mediaMime } from '@/lib/asrarChat/mediaStore';
import { audioToMp3, imageToJpeg, needsJpeg } from '@/lib/asrarChat/shareFile';
import { socialShareLinks } from '@/lib/socialShare';
import { shareFileName, shareFileType, shareKind, shareText } from '@/lib/asrarChat/shareMessage';
import { handleExternalLinkClick } from '@/lib/externalWindow';
import { useAc } from './context';
import { NetworkIcon, inviteUrl } from './referral';
import { Sheet } from './ui';

const MAX_FILE_BYTES = 50 * 1024 * 1024; // au-delà : lien seul

// Vocal : converti en MP3 (le WebM/Opus d'origine arrive en « BIN » illisible
// sur WhatsApp). Photo WebP : convertie en JPEG. Échec de conversion : aucun
// fichier joint (jamais un fichier que le destinataire ne pourrait pas ouvrir).
async function messageFile(m: any, onProgress: (f: number) => void): Promise<File | null> {
  const media = m.media;
  if (!media) return null;
  const name = shareFileName(m);
  const kind = shareKind(m);
  let blob: Blob | null = null;
  try { blob = (await readMedia(m.id, media))?.blob || null; } catch {}
  if (!blob && media.url) {
    const res = await fetch(media.url, { credentials: 'omit' });
    if (!res.ok) throw new Error('download');
    blob = await res.blob();
  }
  if (!blob || !blob.size || blob.size > MAX_FILE_BYTES) return null;
  if (kind === 'audio') blob = await audioToMp3(blob, onProgress);
  else if (kind === 'image' && needsJpeg(blob.type || mediaMime(media)) && /\.jpg$/.test(name)) blob = await imageToJpeg(blob);
  return new File([blob], name, { type: shareFileType(name, blob.type) });
}

const ICON: Record<string, any> = { audio: Mic, image: ImageIcon, video: Video, document: FileText };

export default function ShareMessage({ cid, m, onClose }: { cid: string; m: any; onClose: () => void }) {
  const { notify } = useAc();
  const kind = shareKind(m);
  const [target, setTarget] = useState<{ url: string; group: string } | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [fileState, setFileState] = useState<'none' | 'loading' | 'ready' | 'failed'>(m.media ? 'loading' : 'none');
  const [progress, setProgress] = useState(0);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  useEffect(() => {
    let alive = true;
    ac('msg.share', { cid, mid: m.id })
      .then(async (r: any) => {
        const t = r.invite
          ? { url: inviteUrl(r.invite.inviteCode, r.invite.ref), group: r.invite.title }
          : { url: await referralLink({}), group: '' };
        if (alive) setTarget(t);
      })
      .catch((e: any) => { if (alive) { notify(e.message, 'error'); closeRef.current(); } });
    if (m.media) {
      messageFile(m, (f) => { if (alive) setProgress(f); })
        .then((f) => { if (alive) { setFile(f); setFileState(f ? 'ready' : 'failed'); } })
        .catch(() => { if (alive) setFileState('failed'); });
    }
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- préparé une fois à l'ouverture
  }, [cid, m.id]);

  const text = useMemo(() => (target ? shareText(m, target.url, target.group) : null), [m, target]);
  const withFile = !!file && typeof navigator !== 'undefined' && typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] });
  const ready = !!text && fileState !== 'loading';

  const copy = async () => {
    if (!text) return;
    try { await navigator.clipboard.writeText(text.full); notify('Texte et lien copiés.', 'success'); }
    catch { window.prompt('Copiez le texte :', text.full); }
  };

  const shareNative = async () => {
    if (!text) return;
    if (typeof navigator.share !== 'function') return copy();
    const data: ShareData = withFile ? { files: [file!], text: text.full } : { text: text.full };
    try { await navigator.share(data); closeRef.current(); }
    catch (e: any) {
      if (e?.name === 'AbortError') return;
      // Fichier refusé par l'application choisie : texte et lien seuls.
      if (withFile) { try { await navigator.share({ text: text.full }); closeRef.current(); return; } catch (e2: any) { if (e2?.name === 'AbortError') return; } }
      copy();
    }
  };

  const Icon = ICON[kind];
  return (
    <Sheet title="Partager hors d’ASRAR PRO" onClose={onClose}>
      <div className="ac-share-msg">
        <div className="ac-share-preview">
          {Icon && <span className="ac-share-kind"><Icon size={20} aria-hidden="true" /></span>}
          <p dir="auto">{text ? text.body : (m.text || '')}</p>
        </div>
        <p className="ac-hint">
          {kind === 'text' ? 'Le texte part avec un lien vers ASRAR PRO.'
            : fileState === 'loading' ? <><Loader2 size={13} className="ac-spin" aria-hidden="true" /> {kind === 'audio' ? `Conversion du vocal en MP3…${progress > 0 ? ` ${Math.round(progress * 100)} %` : ''}` : 'Préparation du fichier…'}</>
            : withFile ? (kind === 'audio' ? 'Le vocal est joint en MP3 (lisible sur WhatsApp, Facebook…), avec un lien vers ASRAR PRO.' : 'Le fichier est joint, avec un lien vers ASRAR PRO.')
            : kind === 'audio' ? 'Ce vocal ne peut pas être converti sur cet appareil : le lien permet de l’écouter dans ASRAR PRO.'
            : 'Le fichier ne peut pas être joint depuis cet appareil : le texte et le lien partent seuls.'}
          {target?.group ? <> Chaque personne qui rejoint « {target.group} » par ce lien compte pour votre parrainage.</> : null}
        </p>
        {target && <code className="ac-refshare-url">{target.url}</code>}
        <button type="button" className="ac-btn filled ac-share-go" disabled={!ready} onClick={shareNative}>
          {ready ? <Share2 size={16} aria-hidden="true" /> : <Loader2 size={16} className="ac-spin" aria-hidden="true" />} Partager…
        </button>
        {text && target && (
          <div className="ac-refshare-nets" role="group" aria-label="Partager sur les réseaux sociaux (texte et lien)">
            {socialShareLinks(target.url, text.body.slice(0, 600)).map((n) => (
              <a key={n.id} className={'ac-net ac-net-' + n.id} href={n.href} target="_blank" rel="noopener noreferrer"
                onClick={(e) => handleExternalLinkClick(e, n.href)}>
                <span className="ac-net-icon"><NetworkIcon id={n.id} /></span>
                <span>{n.label}</span>
              </a>
            ))}
          </div>
        )}
        <button type="button" className="ac-btn tonal" disabled={!text} onClick={copy}><Copy size={16} aria-hidden="true" /> Copier le texte et le lien</button>
      </div>
    </Sheet>
  );
}
