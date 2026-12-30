'use client';
// Confirmation avant l'envoi d'un fichier (photo, vidéo ou document) :
// aperçu, destinataire, légende facultative, puis Envoyer ou Annuler.
// Rien ne part tant que l'envoi n'est pas confirmé.
import { useEffect, useMemo, useRef, useState } from 'react';
import { FileText, Send } from 'lucide-react';
import { Sheet, bytes } from './ui';

export type AttachKind = 'image' | 'video' | 'document';

export function attachKind(file: File): AttachKind {
  if (file.type.startsWith('image/')) return 'image';
  if (file.type.startsWith('video/')) return 'video';
  return 'document';
}

const TITLE: Record<AttachKind, string> = { image: 'Envoyer la photo ?', video: 'Envoyer la vidéo ?', document: 'Envoyer le document ?' };

export default function AttachConfirm({ file, to, onCancel, onConfirm }: {
  file: File; to: string; onCancel: () => void; onConfirm: (caption: string) => void;
}) {
  const kind = attachKind(file);
  const url = useMemo(() => (kind === 'document' ? '' : URL.createObjectURL(file)), [file, kind]);
  useEffect(() => () => { if (url) URL.revokeObjectURL(url); }, [url]);
  const [caption, setCaption] = useState('');
  const sendRef = useRef<HTMLButtonElement>(null);
  useEffect(() => { sendRef.current?.focus(); }, []);
  return (
    // Ni le fond ni le bouton retour ne font perdre une légende saisie (sur
    // téléphone, toucher hors du clavier pour le fermer annulait l'envoi).
    <Sheet title={TITLE[kind]} onClose={onCancel} compact backdrop={false} keep={!!caption.trim()}>
      <div className="ac-attach-confirm">
        <div className={'ac-attach-preview ' + kind}>
          {/* eslint-disable-next-line @next/next/no-img-element -- aperçu local (blob:) avant l'envoi */}
          {kind === 'image' && <img src={url} alt={`Aperçu de ${file.name}`} />}
          {kind === 'video' && <video src={url} controls muted playsInline preload="metadata" aria-label={`Aperçu de ${file.name}`} />}
          {kind === 'document' && <span className="ac-attach-doc-icon"><FileText size={30} aria-hidden="true" /></span>}
        </div>
        <p className="ac-attach-meta">
          <strong dir="auto">{file.name}</strong>
          <span>{bytes(file.size)}{to ? <> · à <span dir="auto">{to}</span></> : null}</span>
        </p>
        <label className="ac-field">
          <span>Légende <em>(facultatif)</em></span>
          <textarea value={caption} onChange={(e) => setCaption(e.target.value)} rows={2} maxLength={4000} dir="auto" placeholder="Ajouter une légende…" />
        </label>
        <div className="ac-row-actions ac-attach-actions">
          <button type="button" className="ac-btn tonal" onClick={onCancel}>Annuler</button>
          <button ref={sendRef} type="button" className="ac-btn filled" onClick={() => onConfirm(caption.trim())}><Send size={16} aria-hidden="true" /> Envoyer</button>
        </div>
      </div>
    </Sheet>
  );
}
