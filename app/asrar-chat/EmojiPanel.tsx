'use client';
// Sélecteur d'emojis et de stickers du champ de message (comme WhatsApp :
// le panneau remplace le clavier sous le champ). Un emoji s'insère dans le
// texte ; un sticker part aussitôt comme message.
import { useState } from 'react';
import { STICKERS, stickerById } from '@/lib/asrarChat/logic';

const EMOJIS: { id: string; label: string; list: string[] }[] = [
  { id: 'smileys', label: 'Visages', list: ['😀', '😁', '😂', '🤣', '😊', '😇', '🙂', '😉', '😍', '🥰', '😘', '😋', '😎', '🤩', '🥳', '🤗', '🤔', '🤨', '😐', '😶', '🙄', '😏', '😮', '😯', '😲', '😴', '😌', '😛', '😜', '🤤', '😒', '😔', '😕', '🙃', '😢', '😭', '😤', '😠', '😡', '🤯', '😳', '🥺', '😱', '😨', '😰', '🤭', '🤫', '🤐', '😷', '🤒', '🤕', '🤧', '😵', '🥴'] },
  { id: 'gestes', label: 'Gestes', list: ['🤲', '🙏', '👍', '👎', '👏', '🙌', '👐', '🤝', '👌', '✌️', '🤞', '👋', '✋', '🖐️', '☝️', '👆', '👇', '👈', '👉', '💪', '✍️', '🫶', '🤙', '👊', '✊'] },
  { id: 'coeurs', label: 'Cœurs', list: ['❤️', '🧡', '💛', '💚', '💙', '💜', '🤎', '🖤', '🤍', '💖', '💗', '💓', '💞', '💕', '💯', '✨', '⭐', '🌟', '🔥', '💫'] },
  { id: 'spirituel', label: 'Spirituel', list: ['🕌', '🕋', '📿', '🌙', '☪️', '📖', '📜', '🕯️', '🌅', '🌄', '🌌', '🌠', '🤲', '💧', '🌿', '🌹', '🌺', '🌸', '🍃', '🌴', '🐪', '🏜️', '⏳', '🕰️'] },
  { id: 'objets', label: 'Objets', list: ['📌', '📎', '📝', '📅', '⏰', '📞', '📱', '💻', '💡', '🔑', '🎁', '🎉', '🎊', '🏆', '✅', '❌', '⚠️', '❓', '❗', '💰', '💵', '🛒', '🚗', '✈️', '🏠', '☕', '🍵', '🍯', '🥛', '🌍'] },
];

/** Sticker : formule arabe décorée ou grand emoji (aucune image téléchargée). */
export function Sticker({ id, size = 'large' }: { id: string; size?: 'large' | 'small' }) {
  const s = stickerById(id);
  if (!s) return null;
  if (s.emoji) return <span className={'ac-sticker emoji ' + size} role="img" aria-label="Sticker">{s.emoji}</span>;
  return (
    <span className={'ac-sticker words ' + size} role="img" aria-label={`Sticker ${s.fr}`}>
      <span className="ac-sticker-ar" lang="ar" dir="rtl">{s.ar}</span>
      <span className="ac-sticker-fr">{s.fr}</span>
    </span>
  );
}

export default function EmojiPanel({ onEmoji, onSticker }: { onEmoji: (e: string) => void; onSticker?: (id: string) => void }) {
  const [tab, setTab] = useState<'emojis' | 'stickers'>('emojis');
  const [cat, setCat] = useState(EMOJIS[0].id);
  const list = EMOJIS.find((c) => c.id === cat)!.list;
  return (
    <div className="ac-emoji-panel" role="dialog" aria-label="Emojis et stickers">
      <div className="ac-emoji-tabs" role="tablist">
        <button type="button" role="tab" aria-selected={tab === 'emojis'} className={tab === 'emojis' ? 'on' : ''} onClick={() => setTab('emojis')}>Emojis</button>
        {onSticker && <button type="button" role="tab" aria-selected={tab === 'stickers'} className={tab === 'stickers' ? 'on' : ''} onClick={() => setTab('stickers')}>Stickers</button>}
      </div>
      {tab === 'emojis' ? (
        <>
          <div className="ac-emoji-cats" role="tablist" aria-label="Catégories">
            {EMOJIS.map((c) => (
              <button key={c.id} type="button" role="tab" aria-selected={cat === c.id} className={cat === c.id ? 'on' : ''} onClick={() => setCat(c.id)}>{c.label}</button>
            ))}
          </div>
          <div className="ac-emoji-grid" role="tabpanel">
            {list.map((e) => <button key={e} type="button" onClick={() => onEmoji(e)} aria-label={`Insérer ${e}`}>{e}</button>)}
          </div>
        </>
      ) : (
        <div className="ac-sticker-grid" role="tabpanel">
          {STICKERS.map((s) => (
            <button key={s.id} type="button" onClick={() => onSticker?.(s.id)} aria-label={`Envoyer le sticker ${s.fr || s.emoji}`}>
              <Sticker id={s.id} size="small" />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
