'use client';
// Message gratuit ou payant (propriétaire et administrateurs d'un groupe ou
// d'une chaîne). Payant : publié comme contenu payant — aperçu flouté et
// prix visibles dans la discussion, contenu débloqué après paiement direct
// au vendeur selon SES moyens (Wave, Orange Money, PI-SPI, WhatsApp ; voir
// PostSheet). Gratuit : message ordinaire.
import { useRef, useState } from 'react';
import { Lock, Unlock, Paperclip, X, Loader2 } from 'lucide-react';
import { ac } from '@/lib/asrarChat/client';
import { uploadAsset, resourceTypeOf } from '@/lib/asrarChat/upload';
import { blurredPreview } from '@/lib/asrarChat/blur';
import { POST_ERRORS, PRICE_MIN, PRICE_MAX, fcfa, cleanLine } from '@/lib/asrarChat/logic';
import { useAc } from './context';
import { Sheet, bytes } from './ui';

function kindOf(file: File | null) {
  if (!file) return 'text';
  if (file.type.startsWith('audio/')) return 'audio';
  const rt = resourceTypeOf(file);
  return rt === 'image' ? 'image' : rt === 'video' ? 'video' : 'document';
}

export default function PaidMessageSheet({ cid, onClose, onSent }: { cid: string; onClose: () => void; onSent: () => Promise<void> | void }) {
  const { me, notify, setTab } = useAc();
  const isSeller = !!me.profile?.seller;
  const [paid, setPaid] = useState(isSeller);
  const [price, setPrice] = useState('1000');
  const [teaser, setTeaser] = useState('');
  const [content, setContent] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [progress, setProgress] = useState<number | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const submit = async () => {
    setError('');
    if (!paid) {
      if (!content.trim() && !file) { setError('Écrivez un message ou joignez un fichier.'); return; }
    } else {
      const n = Math.round(Number(price));
      if (!(n >= PRICE_MIN && n <= PRICE_MAX)) { setError(POST_ERRORS.price); return; }
      if (!teaser.trim()) { setError('Ajoutez un aperçu visible avant paiement.'); return; }
      if (!content.trim() && !file) { setError('Ajoutez le contenu (texte ou fichier) débloqué après paiement.'); return; }
    }
    setBusy(true);
    try {
      let asset: any = null;
      if (file) {
        setProgress(0);
        asset = await uploadAsset(file, { visibility: 'private', onProgress: setProgress });
        if (file.type.startsWith('audio/')) asset.audio = true;
      }
      if (!paid) {
        await ac('msg.send', { cid, text: content.trim(), ...(asset ? { asset } : {}) });
      } else {
        const input: any = {
          kind: kindOf(file), title: cleanLine(teaser, 100).length >= 3 ? cleanLine(teaser, 100) : 'Contenu exclusif',
          previewText: teaser.trim(), contentText: content.trim(), price: Math.round(Number(price)), accessDays: 0,
          category: 'autre', assets: asset ? [asset] : [],
        };
        // Aperçu public FLOUTÉ (photo ou vidéo) : seuls ces pixels dégradés sont publics.
        if (file && ['image', 'video'].includes(resourceTypeOf(file)) && !file.type.startsWith('audio/')) {
          try { input.previewImage = await uploadAsset(await blurredPreview(file, { blur: true }), { visibility: 'public', rt: 'image' }); }
          catch { /* aperçu facultatif */ }
        }
        const { pid } = await ac('post.save', input);
        await ac('msg.send', { cid, postId: pid });
      }
      notify(paid ? `Message payant envoyé : ${fcfa(Number(price))}.` : 'Message envoyé.', 'success');
      await onSent();
      onClose();
    } catch (e: any) { setError(e.message); }
    finally { setBusy(false); setProgress(null); }
  };

  return (
    <Sheet title="Message gratuit ou payant" onClose={busy ? () => {} : onClose}>
      <form className="ac-form" onSubmit={(e) => { e.preventDefault(); submit(); }}>
        <div className="ac-segmented" role="radiogroup" aria-label="Accès au message">
          <button type="button" role="radio" aria-checked={!paid} className={!paid ? 'on' : ''} onClick={() => setPaid(false)}><Unlock size={16} aria-hidden="true" /> Gratuit</button>
          <button type="button" role="radio" aria-checked={paid} className={paid ? 'on' : ''} onClick={() => setPaid(true)} disabled={!isSeller}><Lock size={16} aria-hidden="true" /> Payant</button>
        </div>
        {!isSeller && (
          <p className="ac-note">
            <span>Pour vendre, ajoutez d’abord vos moyens de paiement (Wave, Orange Money, PI-SPI, WhatsApp).</span>
            <button type="button" className="ac-btn tonal small" onClick={() => { onClose(); setTab('profile'); }}>Configurer la vente</button>
          </p>
        )}
        {paid && (
          <>
            <label className="ac-field"><span>Prix (FCFA)</span>
              <input type="number" inputMode="numeric" min={PRICE_MIN} max={PRICE_MAX} step={50} value={price} onChange={(e) => setPrice(e.target.value)} />
            </label>
            <label className="ac-field"><span>Aperçu visible avant paiement</span>
              <textarea rows={2} maxLength={400} value={teaser} onChange={(e) => setTeaser(e.target.value)} placeholder="Ex. : Cours complet sur la sourate Al-Kahf (45 min)" dir="auto" />
            </label>
          </>
        )}
        <label className="ac-field"><span>{paid ? 'Contenu débloqué après paiement' : 'Message'}</span>
          <textarea rows={4} maxLength={paid ? 20000 : 4000} value={content} onChange={(e) => setContent(e.target.value)} dir="auto" />
        </label>
        <input ref={fileRef} type="file" hidden accept="image/*,video/*,audio/*,.pdf,.epub,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt,.zip" onChange={(e) => setFile(e.target.files?.[0] || null)} />
        {file ? (
          <div className="ac-file-chip">
            <Paperclip size={16} aria-hidden="true" />
            <span dir="auto">{file.name}</span><small>{bytes(file.size)}</small>
            <button type="button" className="ac-icon-btn" aria-label="Retirer le fichier" onClick={() => { setFile(null); if (fileRef.current) fileRef.current.value = ''; }} disabled={busy}><X size={16} /></button>
          </div>
        ) : (
          <button type="button" className="ac-btn tonal small" onClick={() => fileRef.current?.click()}><Paperclip size={16} aria-hidden="true" /> Joindre un fichier {paid ? '(photo, vidéo, audio, document)' : ''}</button>
        )}
        {paid && file && ['image', 'video'].includes(resourceTypeOf(file)) && !file.type.startsWith('audio/') && (
          <p className="ac-hint">Une version floutée sert d’aperçu ; l’original n’est visible qu’après paiement.</p>
        )}
        {progress !== null && <div className="ac-progress" role="progressbar" aria-valuenow={progress} aria-valuemin={0} aria-valuemax={100} aria-label="Envoi du fichier"><span style={{ width: progress + '%' }} /></div>}
        {error && <p className="ac-form-error" role="alert">{error}</p>}
        <button type="submit" className="ac-btn filled" disabled={busy}>
          {busy ? <Loader2 size={16} className="ac-spin" aria-hidden="true" /> : paid ? <Lock size={16} aria-hidden="true" /> : null}
          {busy ? 'Envoi…' : paid ? `Envoyer pour ${fcfa(Number(price) || 0)}` : 'Envoyer gratuitement'}
        </button>
      </form>
    </Sheet>
  );
}
