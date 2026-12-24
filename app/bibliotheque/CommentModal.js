'use client';
// Commentaires d'un livre : panneau partagé components/CommentsSheet.tsx.
import CommentsSheet from '@/components/CommentsSheet';

export default function CommentModal({ book, comments, loading, error, onClose, onSubmit, onLike }) {
  return (
    <CommentsSheet
      label={'Commentaires — ' + book.text}
      comments={comments}
      loading={loading}
      error={error}
      onClose={onClose}
      onSend={onSubmit}
      onLike={onLike}
      canReply
    />
  );
}
