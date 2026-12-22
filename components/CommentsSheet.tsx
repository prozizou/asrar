'use client';
// Panneau « Commentaires » partagé (Secrets, Bibliothèque) : feuille
// inférieure opaque, en-tête fixe (titre, compteur, croix), liste défilante
// en ordre chronologique, barre de saisie fixe au-dessus du clavier ou de la
// navigation Android. Identité affichée : nom de profil (ou « Membre ») et
// photo — jamais d'e-mail (le serveur ne le renvoie plus).
import { useEffect, useRef, useState } from 'react';
import { X, Send, Trash2, Heart, Reply } from 'lucide-react';
import ModalUntyped from '@/components/Modal';
import SmartImageUntyped from '@/components/SmartImage';
import './comments-sheet.css';

const Modal = ModalUntyped as any;
const SmartImage = SmartImageUntyped as any;

export interface PublicComment {
  id?: string;
  name?: string;
  photo?: string;
  text?: string;
  at?: number;
  /** « J'aime » (si onLike est fourni). */
  likes?: number;
  liked?: boolean;
  /** Commentaire cité (réponse). */
  replyTo?: { id?: string; name?: string; text?: string; deleted?: boolean };
}

/** « 14:05 » aujourd'hui, sinon « 12 nov., 14:05 ». */
export function commentTime(at?: number, now = Date.now()) {
  if (!at) return '';
  const d = new Date(at);
  const time = d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
  if (d.toDateString() === new Date(now).toDateString()) return time;
  const sameYear = d.getFullYear() === new Date(now).getFullYear();
  return d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', ...(sameYear ? {} : { year: 'numeric' }) }) + ', ' + time;
}

export const displayName = (c: PublicComment) => (c.name && !c.name.includes('@') ? c.name : 'Membre');

export default function CommentsSheet({
  open = true,
  title = 'Commentaires',
  label,
  comments,
  loading = false,
  error = '',
  onClose,
  onSend,
  intro,
  readOnlyNote,
  canDelete,
  onDelete,
  onLike,
  canReply = false,
  maxLength = 500,
  className = '',
}: {
  open?: boolean;
  title?: string;
  label?: string;
  comments: PublicComment[];
  loading?: boolean;
  error?: string;
  onClose: () => void;
  /** replyTo : identifiant du commentaire auquel on répond. */
  onSend: (text: string, replyTo?: string) => Promise<boolean>;
  /** Bloc affiché en tête de liste (ex. message commenté). */
  intro?: React.ReactNode;
  /** Saisie indisponible : ce texte remplace la barre de saisie. */
  readOnlyNote?: string;
  canDelete?: (c: PublicComment) => boolean;
  onDelete?: (c: PublicComment) => void;
  onLike?: (c: PublicComment) => void;
  /** Bouton « Répondre » sous chaque commentaire. */
  canReply?: boolean;
  maxLength?: number;
  className?: string;
}) {
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState('');
  const [replyTo, setReplyTo] = useState<PublicComment | null>(null);
  // Zone visible (clavier compris) : la feuille se pose juste au-dessus.
  const [vv, setVv] = useState<{ h: number; kb: number } | null>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (!open) return undefined;
    const v = window.visualViewport;
    const update = () => {
      const h = v ? v.height : window.innerHeight;
      const kb = v ? Math.max(0, Math.round(window.innerHeight - v.height - v.offsetTop)) : 0;
      setVv({ h: Math.round(h), kb });
    };
    update();
    v?.addEventListener('resize', update);
    v?.addEventListener('scroll', update);
    window.addEventListener('resize', update);
    return () => {
      v?.removeEventListener('resize', update);
      v?.removeEventListener('scroll', update);
      window.removeEventListener('resize', update);
    };
  }, [open]);

  // Le dernier commentaire reste visible : défilement en bas à chaque
  // nouvelle liste et quand la zone visible change (clavier).
  useEffect(() => {
    const el = listRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [comments, open, vv?.h]);

  // Champ extensible (1 à 6 lignes).
  useEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = Math.min(el.scrollHeight, 156) + 'px';
  }, [draft]);

  const startReply = (c: PublicComment) => {
    setReplyTo(c);
    setTimeout(() => inputRef.current?.focus(), 0);
  };
  const jumpTo = (id?: string) => {
    const el = id ? listRef.current?.querySelector<HTMLElement>(`[data-cid="${CSS.escape(id)}"]`) : null;
    if (!el) return;
    el.scrollIntoView({ block: 'center', behavior: 'smooth' });
    el.classList.remove('cs-flash'); void el.offsetWidth; el.classList.add('cs-flash');
  };

  const canSend = !!draft.trim() && !sending;

  const submit = async () => {
    const text = draft.trim();
    if (!text || sending) return;
    setSending(true);
    setSendError('');
    try {
      if (await onSend(text, replyTo?.id)) { setDraft(''); setReplyTo(null); } // succès : brouillon effacé
      else setSendError('Envoi impossible. Votre texte est conservé ; réessayez.');
    } catch {
      setSendError('Envoi impossible. Votre texte est conservé ; réessayez.');
    } finally {
      setSending(false);
    }
  };

  const count = comments.length;

  return (
    <Modal open={open} className="cs-overlay" onClose={sending ? undefined : onClose} label={label || title}>
      <div
        className={'cs-sheet' + (className ? ' ' + className : '')}
        // Zone visible réduite (clavier ouvert, petit écran) : la feuille
        // prend toute la hauteur disponible pour garder la liste lisible.
        style={vv ? { bottom: vv.kb, height: vv.h < 560 ? vv.h - 8 : Math.min(640, Math.round(vv.h * 0.78)), maxHeight: vv.h - 8 } : undefined}
        onClick={(e) => e.stopPropagation()}
      >
        <header className="cs-head">
          <h2 className="cs-title">{title}</h2>
          <span className="cs-count" aria-label={`${count} commentaire${count > 1 ? 's' : ''}`}>{count}</span>
          <button type="button" className="cs-close" onClick={onClose} disabled={sending} aria-label="Fermer les commentaires">
            <X size={20} strokeWidth={2.2} aria-hidden="true" />
          </button>
        </header>

        <div className="cs-list" ref={listRef} role="list" aria-label="Liste des commentaires" tabIndex={0}>
          {intro}
          {loading ? (
            <p className="cs-empty">Chargement…</p>
          ) : error ? (
            <p role="alert" className="cs-empty cs-error">{error}</p>
          ) : count === 0 ? (
            <p className="cs-empty">Aucun commentaire. Soyez le premier !</p>
          ) : (
            comments.map((c, i) => {
              const name = displayName(c);
              return (
                <article key={c.id || i} className="cs-item" role="listitem" data-cid={c.id}>
                  <div className="cs-avatar" aria-hidden="true">
                    {c.photo ? (
                      <SmartImage src={c.photo} alt="" fill sizes="36px" style={{ objectFit: 'cover' }} referrerPolicy="no-referrer" />
                    ) : (
                      name.charAt(0).toUpperCase()
                    )}
                  </div>
                  <div className="cs-body">
                    <div className="cs-meta">
                      <span className="cs-name">{name}</span>
                      {c.at ? <time className="cs-time" dateTime={new Date(c.at).toISOString()}>{commentTime(c.at)}</time> : null}
                      {onDelete && canDelete?.(c) && (
                        <button type="button" className="cs-delete" onClick={() => onDelete(c)} aria-label={`Supprimer le commentaire de ${name}`}>
                          <Trash2 size={15} aria-hidden="true" />
                        </button>
                      )}
                    </div>
                    {c.replyTo && (
                      <button type="button" className="cs-quote" onClick={() => jumpTo(c.replyTo?.id)} disabled={c.replyTo.deleted}
                        aria-label={c.replyTo.deleted ? 'Réponse à un commentaire supprimé' : `Réponse à ${c.replyTo.name || 'Membre'}`}>
                        {c.replyTo.deleted ? <em>Commentaire supprimé</em> : <><strong>{c.replyTo.name || 'Membre'}</strong><span dir="auto">{c.replyTo.text}</span></>}
                      </button>
                    )}
                    <p className="cs-text" dir="auto">{c.text}</p>
                    {(onLike || (canReply && !readOnlyNote)) && c.id && (
                      <div className="cs-actions">
                        {onLike && (
                          <button type="button" className={'cs-like' + (c.liked ? ' is-on' : '')} onClick={() => onLike(c)}
                            aria-pressed={!!c.liked} aria-label={`${c.liked ? 'Ne plus aimer' : 'J’aime'} le commentaire de ${name}`}>
                            <Heart size={15} aria-hidden="true" fill={c.liked ? 'currentColor' : 'none'} />
                            {c.likes ? <span>{c.likes}</span> : null}
                          </button>
                        )}
                        {canReply && !readOnlyNote && (
                          <button type="button" className="cs-reply" onClick={() => startReply(c)} aria-label={`Répondre à ${name}`}>
                            <Reply size={15} aria-hidden="true" /> Répondre
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                </article>
              );
            })
          )}
        </div>

        {sendError && <p role="alert" className="cs-send-error">{sendError}</p>}
        {readOnlyNote ? <p className="cs-readonly">{readOnlyNote}</p> : (
        <>
        {replyTo && (
          <div className="cs-replying" role="status">
            <Reply size={15} aria-hidden="true" />
            <p><strong>Réponse à {displayName(replyTo)}</strong><span dir="auto">{replyTo.text}</span></p>
            <button type="button" onClick={() => setReplyTo(null)} aria-label="Annuler la réponse"><X size={16} aria-hidden="true" /></button>
          </div>
        )}
        <div className="cs-composer">
          <textarea
            ref={inputRef}
            className="cs-input"
            rows={1}
            maxLength={maxLength}
            dir="auto"
            placeholder={replyTo ? 'Votre réponse…' : 'Votre commentaire…'}
            aria-label="Votre commentaire"
            value={draft}
            readOnly={sending}
            onChange={(e) => { setDraft(e.target.value); if (sendError) setSendError(''); }}
            // Entrée = nouvelle ligne ; l'envoi se fait par le bouton
            // (Ctrl/⌘ + Entrée au clavier physique).
            enterKeyHint="enter"
            onKeyDown={(e) => {
              if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && !e.nativeEvent.isComposing) { e.preventDefault(); submit(); }
            }}
          />
          <button type="button" className="cs-send" onClick={submit} disabled={!canSend} aria-label={sending ? 'Envoi en cours' : 'Envoyer'}>
            {sending ? <span className="cs-spinner" aria-hidden="true" /> : <Send size={18} aria-hidden="true" />}
            <span>{sending ? 'Envoi…' : 'Envoyer'}</span>
          </button>
        </div>
        </>
        )}
      </div>
    </Modal>
  );
}
