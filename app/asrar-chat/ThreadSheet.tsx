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

const KIND: Record<string, string> = { image: 'Photo', video: 'Vidéo', audio: 'Message vocal', document: 'Document' };

function parentLabel(m: any) {
  if (!m) return '';
  if (m.text) return m.text;
  if (m.poll) return '📊 ' + m.poll.question;
  if (m.sticker) { const s = stickerById(m.sticker); return s ? (s.emoji || s.ar) : 'Sticker'; }
  if (m.post) return m.post.title || 'Publication';
  return KIND[m.media?.kind] || 'Message';
}

export default function ThreadSheet({ cid, mid, onClose, onChanged }: { cid: string; mid: string; onClose: () => void; onChanged?: () => void }) {
  const { me, notify } = useAc();
  const [data, setData] = useState<any>(null);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    try { setData(await ac('thread.list', { cid, mid })); setError(''); }
    catch (e: any) { setError(e.message); }
  }, [cid, mid]);
  useEffect(() => { load(); }, [load]);
  // Nouveaux commentaires des autres pendant la lecture.
  useEffect(() => { const t = setInterval(load, 10_000); return () => clearInterval(t); }, [load]);

  const authors = data?.authors || {};
  const comments = (data?.comments || []).map((c: any) => ({
    id: c.id, uid: c.uid, at: c.at, text: c.text,
    name: c.uid === me.uid ? 'Vous' : authors[c.uid]?.displayName || 'Membre',
    photo: authors[c.uid]?.photo || '',
  }));
  const parent = data?.message;
  const parentName = parent ? (parent.uid === me.uid ? 'Vous' : authors[parent.uid]?.displayName || 'Membre') : '';

  const send = async (text: string) => {
    try { await ac('thread.send', { cid, mid, text }); await load(); onChanged?.(); return true; }
    catch (e: any) { notify(e.message, 'error'); return false; }
  };
  const remove = async (c: any) => {
    if (!window.confirm('Supprimer ce commentaire ?')) return;
    try { await ac('thread.delete', { cid, mid, tid: c.id }); await load(); onChanged?.(); }
    catch (e: any) { notify(e.message, 'error'); }
  };

  return (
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
      intro={parent && (
        <div className="ac-thread-parent" role="note" aria-label={`Message de ${parentName}`}>
          <strong dir="auto">{parentName}</strong>
          <p dir="auto">{parentLabel(parent)}</p>
          <time dateTime={new Date(parent.at).toISOString()}>{clockTime(parent.at)}</time>
        </div>
      )}
    />
  );
}
