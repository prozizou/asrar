'use client';
// Images et documents des discussions rangés sur l'appareil, comme WhatsApp
// (lib/asrarChat/mediaStore.js) : dossiers « Asrar Pro Images » (visibles
// dans la galerie) et « Asrar Pro Documents » du téléphone dans
// l'application Android, cache du navigateur sinon.
//
// Image : téléchargée une fois puis affichée depuis l'appareil ; si le
// téléchargement direct est refusé (CORS), affichage du lien comme avant.
// Document : rangé au premier toucher puis ouvert avec l'application du
// téléphone ; sur le site (ou un ancien APK), lien de téléchargement habituel.
import { useEffect, useRef, useState } from 'react';
import { FileText, Download, Loader2 } from 'lucide-react';
import { readMedia, saveMedia, hasMedia, openMedia } from '@/lib/asrarChat/mediaStore';
import { bytes } from './ui';

// Images déjà affichées pendant la session (adresse locale blob:).
const images = new Map<string, string>();

function saveToBrowser(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

async function fetchBlob(url: string) {
  const res = await fetch(url, { credentials: 'omit' });
  if (!res.ok) throw Object.assign(new Error('http'), { status: res.status });
  return res.blob();
}

export function StoredImage({ id, media, onView, onStale }: {
  id: string; media: any; onView: (src: string) => void; onStale: (url: string) => void;
}) {
  const [local, setLocal] = useState<string>(() => images.get(id) || '');
  const [remote, setRemote] = useState(false); // repli : lien direct
  const ratio = media.w && media.h ? { aspectRatio: `${media.w} / ${media.h}` } : undefined;

  useEffect(() => {
    if (images.has(id)) { setLocal(images.get(id)!); return; }
    let alive = true;
    (async () => {
      const hit = await readMedia(id, media);
      let blob = hit?.blob;
      if (!blob) {
        try { blob = await fetchBlob(media.url); }
        catch (e: any) {
          if (!alive) return;
          if (e?.status === 401 || e?.status === 403) onStale(media.url); // lien expiré : lien neuf, nouvel essai
          else setRemote(true);
          return;
        }
        saveMedia(id, media, blob);
      }
      const src = URL.createObjectURL(blob);
      images.set(id, src);
      if (alive) setLocal(src);
    })();
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- relance seulement à l'arrivée d'un lien neuf
  }, [id, media.url]);

  const src = local || (remote ? media.url : '');
  return (
    <button type="button" className="ac-media-img" onClick={() => src && onView(src)} aria-label="Agrandir l’image">
      {src ? (
        // eslint-disable-next-line @next/next/no-img-element -- fichier local ou lien signé temporaire
        <img src={src} alt="" style={ratio}
          onError={() => { if (!local) onStale(media.url); }} onContextMenu={(e) => e.preventDefault()} />
      ) : (
        <span className="ac-media-wait" style={ratio}><Loader2 size={22} className="ac-spin" aria-hidden="true" /></span>
      )}
    </button>
  );
}

export function StoredDocument({ id, media, onStale }: { id: string; media: any; onStale: (url: string) => void }) {
  const [state, setState] = useState<'idle' | 'loading' | 'error'>('idle');
  const [saved, setSaved] = useState(false);
  const busy = useRef(false);

  useEffect(() => {
    let alive = true;
    hasMedia(id, media).then((ok) => { if (alive) setSaved(ok); });
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- une vérification par message
  }, [id]);

  const open = async (e: React.MouseEvent) => {
    e.preventDefault();
    if (busy.current) return;
    busy.current = true;
    try {
      if (saved) {
        if (await openMedia(id, media)) return;
        const hit = await readMedia(id, media);
        if (hit) { saveToBrowser(hit.blob, media.name || 'document'); return; }
      }
      setState('loading');
      let blob: Blob;
      try { blob = await fetchBlob(media.url); }
      catch (err: any) {
        if (err?.status === 401 || err?.status === 403) onStale(media.url);
        // Téléchargement direct refusé : le navigateur s'en charge.
        else window.open(media.url, '_blank', 'noopener,noreferrer');
        setState(err?.status ? 'error' : 'idle');
        return;
      }
      await saveMedia(id, media, blob);
      setSaved(true);
      setState('idle');
      if (!(await openMedia(id, media))) saveToBrowser(blob, media.name || 'document');
    } finally {
      busy.current = false;
    }
  };

  const meta = [media.fmt?.toUpperCase(), bytes(media.bytes)].filter(Boolean).join(' · ');
  return (
    <a className="ac-media-doc" href={media.url} target="_blank" rel="noopener noreferrer" onClick={open} aria-busy={state === 'loading'}>
      <FileText size={26} aria-hidden="true" />
      <span>
        <strong dir="auto">{media.name || 'Document'}</strong>
        <small>{state === 'loading' ? 'Téléchargement…' : state === 'error' ? 'Échec. Touchez pour réessayer.' : saved ? [meta, 'Sur l’appareil'].filter(Boolean).join(' · ') : meta}</small>
      </span>
      {state === 'loading' ? <Loader2 size={18} className="ac-spin" aria-hidden="true" /> : !saved && <Download size={18} aria-hidden="true" />}
    </a>
  );
}
