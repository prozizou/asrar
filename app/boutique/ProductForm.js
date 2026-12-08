'use client';
// Fiche « Ajouter / Modifier un produit » (plein écran mobile, carte au
// bureau) : fond uni, en-tête avec une seule flèche Retour, champs
// uniformes, prix formaté en FCFA, 1 à 5 photos (la première est la
// principale) et bouton d'enregistrement fixe en bas. Règle des photos
// partagée avec l'API : lib/productPhotos.js.
import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, X, Plus, Camera, MessageCircle } from 'lucide-react';
import Modal from '@/components/Modal';
import { apiPost } from '@/lib/api';
import { uploadImage } from '@/lib/cloudinary';
import { optimImg } from '@/lib/img';
import { CHAINS } from '@/lib/market';
import { MAX_PHOTOS, photoCountError, makeMainPhoto, priceDigits, formatPrice } from '@/lib/productPhotos';
import SmartImage from '@/components/SmartImage';

export default function ProductForm({ product, onClose, onSaved, notify }) {
  const isEdit = !!product;
  const [name, setName] = useState(product?.produit || '');
  const [price, setPrice] = useState(priceDigits(product?.Prix));
  const devise = product?.devise || 'FCFA';
  const [chain, setChain] = useState(product?.chain || '');
  const [desc, setDesc] = useState(product?.description || '');
  const [note, setNote] = useState('');
  const [errorField, setErrorField] = useState('');
  const [imagesError, setImagesError] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState(false);

  // Galerie : { file: File|null, url: string }. file = nouvelle image à
  // téléverser ; url seule = image déjà hébergée (édition).
  const [images, setImages] = useState(() => {
    if (!product) return [];
    const src =
      Array.isArray(product.images) && product.images.length ? product.images : product.Image ? [product.Image] : [];
    return src.filter(Boolean).slice(0, MAX_PHOTOS).map((u) => ({ file: null, url: u }));
  });

  const refs = { pName: useRef(null), pPrice: useRef(null), pChain: useRef(null), pDesc: useRef(null) };
  const fileInputRef = useRef(null);

  // Révoque les object URLs des images locales au démontage.
  useEffect(() => {
    return () => images.forEach((im) => im.file && im.url && URL.revokeObjectURL(im.url));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const addImages = (e) => {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    if (!files.length) return;
    const place = MAX_PHOTOS - images.length;
    if (place <= 0) {
      notify(`${MAX_PHOTOS} photos au maximum.`);
      return;
    }
    if (files.length > place) notify(`${place} photo${place > 1 ? 's ajoutées' : ' ajoutée'} : ${MAX_PHOTOS} au maximum.`);
    const added = files.slice(0, place).map((f) => ({ file: f, url: URL.createObjectURL(f) }));
    setImages((prev) => [...prev, ...added]);
    setImagesError(false);
  };

  const removeImage = (i) => {
    setImages((prev) => {
      const im = prev[i];
      if (im && im.file && im.url) URL.revokeObjectURL(im.url);
      return prev.filter((_, idx) => idx !== i);
    });
  };

  // Touche une miniature : elle devient la photo principale.
  const setMain = (i) => setImages((prev) => makeMainPhoto(prev, i));

  // Validation dans l'ordre du formulaire ; au premier champ manquant :
  // toast + focus + surlignage.
  const validate = () => {
    const checks = [
      { id: 'pName', ok: name.trim().length > 0, msg: 'Indiquez le nom du produit.' },
      { id: 'pPrice', ok: parseInt(price, 10) > 0, msg: 'Indiquez un prix valide (supérieur à 0).' },
      { id: 'pChain', ok: chain.trim().length > 0, msg: 'Choisissez une catégorie.' },
      { id: 'pDesc', ok: desc.trim().length > 0, msg: 'Ajoutez une description du produit.' },
    ];
    setErrorField('');
    setImagesError(false);
    for (const c of checks) {
      if (c.ok) continue;
      notify(c.msg);
      setErrorField(c.id);
      const el = refs[c.id].current;
      if (el) {
        el.focus();
        el.scrollIntoView({ block: 'center', behavior: 'smooth' });
      }
      return false;
    }
    const photoError = photoCountError(images.length);
    if (photoError) {
      notify(photoError);
      setImagesError(true);
      return false;
    }
    return true;
  };

  const save = async () => {
    if (saving || !validate()) return;
    setSaving(true); setSaveError(false);
    try {
      // Téléverse uniquement les nouvelles images ; conserve les URL existantes.
      const urls = [];
      for (let i = 0; i < images.length; i++) {
        const im = images[i];
        if (im.file) {
          setNote(`Envoi de la photo ${i + 1}/${images.length}…`);
          urls.push(await uploadImage(im.file, 'products'));
        } else {
          urls.push(im.url);
        }
      }
      setNote('Enregistrement…');
      const payload = {
        key: (isEdit && product._key) || undefined,
        produit: name.trim(),
        Prix: price,
        devise,
        chain,
        images: urls, // 1 à 5 photos, la première est la principale
        Image: urls[0] || '', // compat : image principale
        description: desc.trim(),
        // `number` n'est pas envoyé : le serveur reprend le téléphone de la boutique.
      };
      await apiPost('shop', { action: 'save-product', product: payload });
      notify('Produit enregistré.', 'success');
      onSaved();
    } catch (e) {
      setSaveError(true);
      setNote('Le produit n’a pas été enregistré. Vos informations sont conservées ; réessayez.');
    } finally {
      setSaving(false);
    }
  };

  const cls = (id) => (errorField === id ? ' bq-field-error' : '');

  const count = images.length;

  return (
    <Modal className="bq-modal-overlay bq-product-overlay open" onClose={saving ? undefined : onClose} label={isEdit ? 'Modifier le produit' : 'Ajouter un produit'}>
      <div className="bq-modal bq-product-sheet">
        <header className="bq-modal-topbar">
          <button type="button" className="bq-modal-back" onClick={onClose} disabled={saving} aria-label="Retour">
            <ArrowLeft size={22} strokeWidth={2} aria-hidden="true" />
          </button>
          <h3>{isEdit ? 'Modifier le produit' : 'Ajouter un produit'}</h3>
        </header>

        <div className="bq-form-scroll">
          <fieldset className="bq-form bq-form-fields bq-pf" disabled={saving}>
            <div className="bq-pf-field">
              <div className="bq-pf-label-row">
                <span className="bq-pf-label" id="pf-photos-label">Photos du produit *</span>
                <span className={'bq-pf-count' + (count >= MAX_PHOTOS ? ' full' : '')} aria-live="polite">{count}/{MAX_PHOTOS}</span>
              </div>
              <span className="bq-pf-hint">1 à 5 photos · touchez une miniature pour la mettre en couverture</span>
              <input ref={fileInputRef} type="file" accept="image/*" multiple onChange={addImages} hidden aria-label="Choisir des photos" />
              <div className={'bq-photo-grid' + (imagesError ? ' bq-field-error' : '')} role="group" aria-labelledby="pf-photos-label">
                {images.map((im, i) => (
                  <div key={im.url} className={'bq-photo' + (i === 0 ? ' main' : '')}>
                    <button type="button" className="bq-photo-pick" onClick={() => setMain(i)} disabled={i === 0}
                      aria-label={i === 0 ? `Photo ${i + 1}, principale` : `Photo ${i + 1} : définir comme principale`}>
                      <SmartImage src={optimImg(im.url, 240)} alt="" fill sizes="96px" style={{ objectFit: 'cover' }} />
                    </button>
                    {i === 0 && <span className="bq-photo-badge">Principale</span>}
                    <button type="button" className="bq-photo-remove" onClick={() => removeImage(i)} aria-label={`Supprimer la photo ${i + 1}`}>
                      <X size={14} strokeWidth={2.5} aria-hidden="true" />
                    </button>
                  </div>
                ))}
                {count < MAX_PHOTOS && (
                  <button type="button" className={'bq-photo-add' + (count === 0 ? ' empty' : '')} onClick={() => fileInputRef.current?.click()}
                    aria-label={count === 0 ? 'Ajouter des photos' : 'Ajouter une photo'}>
                    {count === 0 ? <Camera size={22} strokeWidth={2} aria-hidden="true" /> : <Plus size={22} strokeWidth={2} aria-hidden="true" />}
                    <span>Ajouter</span>
                  </button>
                )}
              </div>
            </div>

            <label className="bq-pf-field">
              <span className="bq-pf-label">Nom du produit *</span>
              <input ref={refs.pName} type="text" maxLength={120} placeholder="Ex : Encens de protection"
                className={cls('pName').trim()} value={name} onChange={(e) => setName(e.target.value)} />
            </label>

            <label className="bq-pf-field">
              <span className="bq-pf-label">Prix *</span>
              <div className={'bq-price-group' + cls('pPrice')}>
                <input id="product-price" ref={refs.pPrice} type="text" inputMode="numeric" autoComplete="off" placeholder="2 000"
                  value={formatPrice(price)} onChange={(e) => setPrice(priceDigits(e.target.value))} />
                <span className="bq-price-currency" aria-hidden="true">{devise}</span>
              </div>
            </label>

            <label className="bq-pf-field">
              <span className="bq-pf-label">Catégorie *</span>
              <div className="bq-select-wrap">
                <select ref={refs.pChain} className={cls('pChain').trim()} value={chain} onChange={(e) => setChain(e.target.value)}>
                  <option value="">Choisir une catégorie</option>
                  {CHAINS.map((c) => (
                    <option key={c} value={c}>{c.charAt(0).toUpperCase() + c.slice(1)}</option>
                  ))}
                </select>
              </div>
            </label>

            <label className="bq-pf-field">
              <span className="bq-pf-label">Description *</span>
              <textarea ref={refs.pDesc} maxLength={1000} rows={4} placeholder="Détaillez le produit…"
                className={cls('pDesc').trim()} value={desc} onChange={(e) => setDesc(e.target.value)} />
            </label>

            <p className="bq-pf-whatsapp">
              <MessageCircle size={14} strokeWidth={2} aria-hidden="true" />
              Les acheteurs vous contactent sur le WhatsApp de la boutique.
            </p>
          </fieldset>
        </div>

        <div className="bq-modal-footer">
          {note && <p role={saveError ? 'alert' : 'status'} className={saveError ? 'bq-note bq-save-error' : 'bq-note'} style={{ margin: '0 0 8px' }}>{note}</p>}
          <button type="button" className="bq-btn bq-pf-submit" onClick={save} disabled={saving}>
            {saving ? 'Enregistrement…' : isEdit ? 'Enregistrer les modifications' : 'Ajouter le produit'}
          </button>
        </div>
      </div>
    </Modal>
  );
}
