'use client';
// Discussion parallèle d'un message : commentaires affichés sous le message
// commenté, sans encombrer la discussion principale (comme les commentaires
// d'une chaîne Telegram). Panneau commun components/CommentsSheet.
import { useCallback, useEffect, useState } from 'react';
import CommentsSheet from '@/components/CommentsSheet';
import { ac } from '@/lib/asrarChat/client';
import { COMMENT_MAX, stickerById } from '@/lib/asrarChat/logic';
import { clockTime } from '@/lib/asrarChat/conversation';
import { useAc } from './context';
import { Modal } from './ui';
import { StoredImage, StoredDocument } from './StoredMedia';
import { X } from 'lucide-react';

const KIND: Record<string, string> = { image: 'Photo', video: 'Vidéo', audio: 'Message vocal', document: 'Document' };

function parentLabel(m: any) {
  if (!m) return '';
  if (m.text) return m.text;
  if (m.media && m.media.kind !== 'audio') return ''; // la pièce jointe est affichée
  if (m.poll) return '📊 ' + m.poll.question;
  if (m.sticker) { const s = stickerById(m.sticker); return s ? (s.emoji || s.ar) : 'Sticker'; }
  if (m.post) return m.post.title || 'Publication';
  return KIND[m.media?.kind] || 'Message';
}

export default function ThreadSheet({ cid, mid, onClose, onChanged }: { cid: string; mid: string; onClose: () => void; onChanged?: () => void }) {
  const { me, notify } = useAc();
  const [data, setData] = useState<any>(null);
  const [error, setError] = useState('');
  const [viewer, setViewer] = useState<string | null>(null);

  const load = useCallback(async () => {
    try { setData(await ac('thread.list', { cid, mid })); setError(''); }
    catch (e: any) { setError(e.message); }
  }, [cid, mid]);
  useEffect(() => { load(); }, [load]);
  // Nouveaux commentaires des autres pendant la lecture.
  // Pas de relève en arrière-plan ; mise à jour au retour sur l'application.
  useEffect(() => {
    const t = setInterval(() => { if (document.visibilityState === 'visible') load(); }, 10_000);
    const onShow = () => { if (document.visibilityState === 'visible') load(); };
    document.addEventListener('visibilitychange', onShow);
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', onShow); };
  }, [load]);

  const authors = data?.authors || {};
  const nameOf = (uid: string) => (uid === me.uid ? 'Vous' : authors[uid]?.displayName || 'Membre');
  const comments = (data?.comments || []).map((c: any) => ({
    id: c.id, uid: c.uid, at: c.at, text: c.text,
    name: nameOf(c.uid),
    photo: authors[c.uid]?.photo || '',
    likes: c.likes || 0, liked: !!c.liked,
    replyTo: c.replyTo ? (c.replyTo.deleted ? { id: c.replyTo.id, deleted: true } : { id: c.replyTo.id, name: nameOf(c.replyTo.uid), text: c.replyTo.text }) : undefined,
  }));
  const parent = data?.message;
  const parentName = parent ? (parent.uid === me.uid ? 'Vous' : authors[parent.uid]?.displayName || 'Membre') : '';

  const send = async (text: string, replyTo?: string) => {
    try { await ac('thread.send', { cid, mid, text, ...(replyTo ? { replyTo } : {}) }); await load(); onChanged?.(); return true; }
    catch (e: any) { notify(e.message, 'error'); return false; }
  };
  const remove = async (c: any) => {
    if (!window.confirm('Supprimer ce commentaire ?')) return;
    try { await ac('thread.delete', { cid, mid, tid: c.id }); await load(); onChanged?.(); }
    catch (e: any) { notify(e.message, 'error'); }
  };

  // J'aime : affiché tout de suite, puis confirmé par le serveur.
  const like = async (c: any) => {
    const flip = (x: any) => (x.id === c.id ? { ...x, liked: !c.liked, likes: Math.max(0, (x.likes || 0) + (c.liked ? -1 : 1)) } : x);
    setData((d: any) => (d ? { ...d, comments: d.comments.map(flip) } : d));
    try {
      const r = await ac('thread.like', { cid, mid, tid: c.id });
      setData((d: any) => (d ? { ...d, comments: d.comments.map((x: any) => (x.id === c.id ? { ...x, liked: r.liked, likes: r.likes } : x)) } : d));
    } catch (e: any) { notify(e.message, 'error'); load(); }
  };

  // Lien de fichier expiré : nouvelle lecture du fil, qui donne un lien neuf.
  const stale = () => { load(); };
  const media = parent?.media;
  const label = parentLabel(parent);

  return (
    <>
    <CommentsSheet
      className="ac-thread"
      title="Commentaires"
      label="Commentaires du message"
      comments={comments}
      loading={!data && !error}
      error={error}
      maxLength={COMMENT_MAX}
      onClose={onClose}
      onSend={send}
      readOnlyNote={data && !data.canComment ? 'Rejoignez la discussion pour commenter.' : undefined}
      canDelete={(c: any) => c.uid === me.uid || !!data?.canModerate}
      onDelete={remove}
      onLike={data?.canComment ? like : undefined}
      canReply
      intro={parent && (
        <div className="ac-thread-parent" role="note" aria-label={`Message de ${parentName}`}>
          <strong dir="auto">{parentName}</strong>
          {media?.kind === 'image' && (
            <div className="ac-thread-media"><StoredImage id={parent.id || mid} media={media} onView={setViewer} onStale={stale} /></div>
          )}
          {media?.kind === 'video' && (
            <video className="ac-thread-media ac-media-video" src={media.url} controls preload="metadata" playsInline controlsList="nodownload"
              onError={stale} onContextMenu={(e) => e.preventDefault()} />
          )}
          {media?.kind === 'document' && (
            <div className="ac-thread-media"><StoredDocument id={parent.id || mid} media={media} onStale={stale} /></div>
          )}
          {label && <p dir="auto">{label}</p>}
          <time dateTime={new Date(parent.at).toISOString()}>{clockTime(parent.at)}</time>
        </div>
      )}
    />
    {viewer && (
      <Modal className="ac-viewer" label="Image" onClose={() => setViewer(null)}>
        <button type="button" className="ac-icon-btn ac-viewer-close" aria-label="Fermer" onClick={() => setViewer(null)}><X size={22} /></button>
        {/* eslint-disable-next-line @next/next/no-img-element -- fichier local ou lien signé temporaire */}
        <img src={viewer} alt="" onContextMenu={(e) => e.preventDefault()} />
      </Modal>
    )}
    </>
  );
}
