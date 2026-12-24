'use client';
// Commentaires d'un secret : panneau partagé components/CommentsSheet.tsx.
import { useEffect } from 'react';
import CommentsSheet from '@/components/CommentsSheet';

export default function CommentSheet({ open, comments, onClose, onPost, onLike }) {
  // Masque le bouton flottant du lecteur pendant l'ouverture (asrar.css).
  useEffect(() => {
    document.body.classList.toggle('comment-open', !!open);
    return () => document.body.classList.remove('comment-open');
  }, [open]);
  return <CommentsSheet open={open} comments={comments} onClose={onClose} onSend={(text, replyTo) => onPost(text, undefined, replyTo)} onLike={onLike} canReply />;
}
