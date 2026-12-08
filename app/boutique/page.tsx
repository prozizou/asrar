'use client';
// Module « Ma Boutique » — port de boutique.html/boutique.js en React.
// Flux : (1) pas vendeur actif → demande d'ouverture via WhatsApp ;
//        (2) vendeur actif → édition de la boutique + CRUD produits via /api/shop.
// Toutes les écritures passent par le serveur (Admin SDK) : le client n'impose
// jamais l'uid/email — ils viennent du jeton vérifié côté serveur.
//
// TypeScript (batch 4/7, cf. tsconfig.json) : Seller/Product/Stats sont des
// types locaux reflétant la forme réellement manipulée ici (réponses de
// /api/shop, cf. pages/api/shop.js). ProductForm.js et SmartImage.js/
// Spinner.js restent en .js (composants partagés, hors scope de ce batch) —
// mêmes principes que dans les batches précédents (#114, #116, #118).
import './boutique.css';
import ModalUntyped from '@/components/Modal';
import ViewState from '@/components/ViewState';
import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { apiPost } from '@/lib/api';
import { uploadImage } from '@/lib/cloudinary';
import { optimImg } from '@/lib/img';
import SmartImageUntyped from '@/components/SmartImage';
import SubscriptionPlansUntyped from '@/components/SubscriptionPlans';
import { BOUTIQUE_PLAN } from '@/lib/plans';
import { Share2, ArrowLeft, Store, ChartColumn, Eye, Heart, MessageCircle, ShoppingBag, Pencil, Trash2, Plus, MoreHorizontal, Camera, Check, RefreshCw, ChevronDown } from 'lucide-react';
import OrdersList from '@/components/OrdersList';
import { shareShop } from '@/lib/share';
import { formatCount } from '@/lib/market';
import { useToast } from '@/components/useToast';
import SpinnerUntyped from '@/components/Spinner';
import ProductForm from './ProductForm';

const Modal = ModalUntyped as any;
const SmartImage = SmartImageUntyped as any;
const Spinner = SpinnerUntyped as any;
const SubscriptionPlans = SubscriptionPlansUntyped as any;

type View = 'loading' | 'gate' | 'shop' | 'error';
type Tab = 'produits' | 'commandes' | 'parametres';
const TABS: { id: Tab; label: string }[] = [
  { id: 'produits', label: 'Produits' },
  { id: 'commandes', label: 'Commandes' },
  { id: 'parametres', label: 'Paramètres' },
];

interface Seller {
  email?: string;
  expiresAt?: number;
  shop?: { name?: string; description?: string; phone?: string; logo?: string };
  [k: string]: any;
}

interface Product {
  _key: string;
  Image?: string;
  produit?: string;
  Prix?: number;
  devise?: string;
  chain?: string;
  [k: string]: any;
}

interface Stats {
  totalViews: number;
  totalLikes: number;
  totalComments: number;
  totalOrders: number;
  perProduct: Record<string, { views: number; likes: number; comments: number; orders: number }>;
}

export default function BoutiquePage() {
  const { notify, toast } = useToast();
  const [savingShop, setSavingShop] = useState(false);
  const [deletingKey, setDeletingKey] = useState<string | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [actionError, setActionError] = useState('');
  const [view, setView] = useState<View>('loading');
  const [seller, setSeller] = useState<Seller | null>(null);
  const [products, setProducts] = useState<Product[]>([]);
  const [vendorKey, setVendorKey] = useState('');

  // Champs de la fiche boutique
  const [shopName, setShopName] = useState('');
  const [shopDesc, setShopDesc] = useState('');
  const [shopPhone, setShopPhone] = useState('');
  const [logoFile, setLogoFile] = useState<File | null>(null);
  const [logoPreview, setLogoPreview] = useState('');
  const [imgErrors, setImgErrors] = useState<Record<string, boolean>>({}); // { [productKey]: true } — image indisponible → repli 🔮
  const markImgError = useCallback((key: string) => setImgErrors((prev) => (prev[key] ? prev : { ...prev, [key]: true })), []);

  // Formulaire produit (null = fermé)
  const [formProduct, setFormProduct] = useState<Product | null | undefined>(undefined); // undefined=fermé, null=ajout, obj=édition

  // Statistiques (propriétaire seulement) : vues/likes/commentaires/commandes
  const [stats, setStats] = useState<Stats | null>(null);

  // Onglet actif (Produits à l'ouverture), menu ⋯ ouvert, confirmation
  // d'enregistrement des paramètres, abonnement affiché par « Prolonger ».
  const [tab, setTab] = useState<Tab>('produits');
  const [menuKey, setMenuKey] = useState<string | null>(null);
  const [shopSaved, setShopSaved] = useState(false);
  const logoInputRef = useRef<HTMLInputElement>(null);

  const bootRef = useRef(false);

  // `quiet` : rechargement après une action, sans repasser par l'écran de
  // chargement (l'onglet et le défilement restent en place).
  const loadStatus = useCallback(async (quiet = false) => {
    if (!quiet) setView('loading');
    try {
      const data = await apiPost('shop', { action: 'me' });
      if (data.active) {
        const shop = (data.seller && data.seller.shop) || {};
        setSeller(data.seller);
        setProducts(data.products || []);
        setVendorKey(typeof data.vendorKey === 'string' ? data.vendorKey : '');
        setShopName(shop.name || '');
        setShopDesc(shop.description || '');
        setShopPhone(shop.phone || '');
        setLogoFile(null);
        setLogoPreview(shop.logo || '');
        setView('shop');
      } else {
        setView('gate');
      }
    } catch (e: any) {
      setView('error');
    }
  }, []);

  useEffect(() => {
    if (bootRef.current) return;
    bootRef.current = true;
    // Compat : nettoie d'anciens ?token=/?canceled= d'URL (plus de paiement en ligne).
    try {
      const params = new URLSearchParams(location.search);
      if (params.has('token') || params.has('canceled')) {
        history.replaceState({}, document.title, location.pathname);
      }
    } catch {}
    loadStatus();
  }, [loadStatus]);

  // Statistiques : agrégées côté serveur (Admin SDK, api/shop.js action="stats")
  // — pas de lecture RTDB directe côté client, donc aucune dépendance à des
  // règles de sécurité pour un nœud comme views/product.
  useEffect(() => {
    if (view !== 'shop' || products.length === 0) {
      setStats(null);
      return undefined;
    }
    let cancelled = false;
    apiPost('shop', { action: 'stats' })
      .then((data) => {
        if (!cancelled) setStats(data);
      })
      .catch(() => {
        /* statistiques non bloquantes */
      });
    return () => {
      cancelled = true;
    };
  }, [products, view]);

  useEffect(() => {
    if (!menuKey) return undefined;
    const close = (e: Event) => {
      if (e instanceof KeyboardEvent && e.key !== 'Escape') return;
      if (e.type === 'pointerdown' && (e.target as Element)?.closest?.('.bq-row-menu')) return;
      setMenuKey(null);
    };
    document.addEventListener('pointerdown', close);
    document.addEventListener('keydown', close);
    return () => { document.removeEventListener('pointerdown', close); document.removeEventListener('keydown', close); };
  }, [menuKey]);

  const onLogoChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (!f) return;
    setLogoFile(f);
    setLogoPreview(URL.createObjectURL(f));
    setShopSaved(false);
  };

  useEffect(() => () => { if (logoPreview.startsWith('blob:')) URL.revokeObjectURL(logoPreview); }, [logoPreview]);

  const saveShop = async () => {
    if (savingShop) return;
    if (!shopName.trim()) {
      notify('Le nom de la boutique est requis.');
      return;
    }
    setSavingShop(true); setActionError('');
    try {
      let logoUrl;
      if (logoFile) logoUrl = await uploadImage(logoFile, 'shop_logos');
      await apiPost('shop', { action: 'save-shop', shop: { name: shopName.trim(), description: shopDesc.trim(), phone: shopPhone.trim() }, logoUrl });
      notify('Boutique enregistrée.', 'success');
      setShopSaved(true);
      await loadStatus(true);
    } catch (e: any) {
      setActionError('La boutique n’a pas été enregistrée. Vos modifications sont conservées ; réessayez.');
    } finally { setSavingShop(false); }
  };

  const deleteProduct = async () => {
    if (!deletingKey || deleteBusy) return;
    setDeleteBusy(true); setActionError('');
    try {
      const removed = products.find((p) => p._key === deletingKey)?.produit || 'Produit';
      await apiPost('shop', { action: 'delete-product', key: deletingKey });
      setDeletingKey(null);
      notify(`« ${removed} » supprimé.`, 'success');
      await loadStatus(true);
    } catch {
      setActionError('La suppression n’a pas été confirmée. Le produit est conservé ; réessayez.');
    } finally { setDeleteBusy(false); }
  };

  const expiry =
    seller && typeof seller.expiresAt === 'number'
      ? new Date(seller.expiresAt).toLocaleDateString('fr-FR', { day: '2-digit', month: 'long', year: 'numeric' })
      : null;

  const canShare = !!vendorKey && (products.length > 0 || !!seller?.viaBoutique);
  const displayName = shopName.trim() || seller?.shop?.name || 'Ma boutique';
  const savedLogo = seller?.shop?.logo || '';
  const editField = <T,>(set: (v: T) => void) => (v: T) => { set(v); setShopSaved(false); };
  const productName = (p?: Product) => p?.produit || 'Produit';
  const deleting = products.find((p) => p._key === deletingKey);

  if (view === 'shop') {
    return (
      <div className="boutique-page bq-app">
        {/* En-tête compact : logo, nom, statut (vert), Partager, Prolonger. */}
        <header className="bq-head">
          <Link href="/marche" className="bq-head-back" aria-label="Retour au marché">
            <ArrowLeft size={22} aria-hidden="true" />
          </Link>
          <div className="bq-head-logo" aria-hidden="true">
            {savedLogo ? <SmartImage src={optimImg(savedLogo, 120)} alt="" fill sizes="44px" style={{ objectFit: 'cover' }} /> : <Store size={22} strokeWidth={1.8} />}
          </div>
          <div className="bq-head-text">
            <h1 className="bq-head-name">{seller?.shop?.name || 'Ma boutique'}</h1>
            <p className="bq-head-status"><span className="bq-dot" aria-hidden="true" /> Active{expiry && <span className="bq-head-expiry"> · jusqu’au {expiry}</span>}</p>
          </div>
        </header>
        <div className="bq-head-actions">
          {canShare && (
            <button type="button" className="bq-chip" onClick={() => shareShop({ id: vendorKey, name: displayName }, true)}>
              <Share2 size={16} aria-hidden="true" /> Partager
            </button>
          )}
          <button type="button" className="bq-chip" onClick={() => setView('gate')}>
            <RefreshCw size={16} aria-hidden="true" /> Prolonger
          </button>
        </div>

        <nav className="bq-tabs" role="tablist" aria-label="Ma boutique">
          {TABS.map((t) => (
            <button key={t.id} type="button" role="tab" id={'bq-tab-' + t.id} aria-controls={'bq-panel-' + t.id}
              aria-selected={tab === t.id} className={'bq-tab' + (tab === t.id ? ' active' : '')} onClick={() => setTab(t.id)}>
              {t.label}{t.id === 'produits' && <span className="bq-tab-count">{products.length}</span>}
            </button>
          ))}
        </nav>

        {actionError && !deletingKey && <p role="alert" className="view-feedback view-feedback-error bq-alert">{actionError}</p>}

        {tab === 'produits' && (
          <section className="bq-panel" role="tabpanel" id="bq-panel-produits" aria-labelledby="bq-tab-produits">
            <button type="button" className="bq-btn bq-add" onClick={() => setFormProduct(null)}>
              <Plus size={18} strokeWidth={2.5} aria-hidden="true" /> Ajouter un produit
            </button>
            {!canShare && vendorKey && <p className="bq-share-hint">Ajoutez un premier produit pour pouvoir partager votre boutique sur les réseaux sociaux.</p>}

            {stats && (
              <details className="bq-stats">
                <summary>
                  <ChartColumn size={16} className="bq-h-icon" aria-hidden="true" />
                  <span className="bq-stats-title">Statistiques</span>
                  <span className="bq-stats-summary">
                    <span><Eye size={13} aria-hidden="true" /> {formatCount(stats.totalViews)}</span>
                    <span><ShoppingBag size={13} aria-hidden="true" /> {formatCount(stats.totalOrders)}</span>
                  </span>
                  <ChevronDown size={16} className="bq-stats-chevron" aria-hidden="true" />
                </summary>
                <div className="bq-stats-grid">
                  <div className="bq-stat"><span className="bq-stat-num">{formatCount(stats.totalViews)}</span><span className="bq-stat-label"><Eye size={13} aria-hidden="true" /> Vues</span></div>
                  <div className="bq-stat"><span className="bq-stat-num">{formatCount(stats.totalLikes)}</span><span className="bq-stat-label"><Heart size={13} aria-hidden="true" /> Likes</span></div>
                  <div className="bq-stat"><span className="bq-stat-num">{formatCount(stats.totalComments)}</span><span className="bq-stat-label"><MessageCircle size={13} aria-hidden="true" /> Commentaires</span></div>
                  <div className="bq-stat"><span className="bq-stat-num">{formatCount(stats.totalOrders)}</span><span className="bq-stat-label"><ShoppingBag size={13} aria-hidden="true" /> Commandes confirmées</span></div>
                </div>
                <ul className="bq-stats-products">
                  {products.filter((p) => stats.perProduct[p._key]).map((p) => {
                    const st = stats.perProduct[p._key];
                    return (
                      <li key={p._key}>
                        <span className="bq-stats-pname">{productName(p)}</span>
                        <span className="bq-prod-stats">
                          <span><Eye size={12} aria-label="Vues" /> {formatCount(st.views)}</span>
                          <span><Heart size={12} aria-label="Likes" /> {formatCount(st.likes)}</span>
                          <span><MessageCircle size={12} aria-label="Commentaires" /> {formatCount(st.comments)}</span>
                          <span><ShoppingBag size={12} aria-label="Commandes" /> {formatCount(st.orders)}</span>
                        </span>
                      </li>
                    );
                  })}
                </ul>
              </details>
            )}

            {products.length === 0 ? (
              <p className="bq-empty">Aucun produit pour l’instant. Touchez « Ajouter un produit ».</p>
            ) : (
              <ul className="bq-list" aria-label="Catalogue">
                {products.map((p) => (
                  <li key={p._key} className="bq-row">
                    <div className="bq-row-thumb">
                      {p.Image && !imgErrors[p._key] ? (
                        <SmartImage src={optimImg(p.Image, 200)} alt="" fill sizes="60px" style={{ objectFit: 'cover' }} onError={() => markImgError(p._key)} />
                      ) : (
                        <Store size={24} strokeWidth={1.7} aria-hidden="true" />
                      )}
                    </div>
                    <div className="bq-row-body">
                      <p className="bq-row-name">{productName(p)}</p>
                      <p className="bq-row-price">{Number(p.Prix || 0).toLocaleString('fr-FR')} {p.devise || 'FCFA'}</p>
                    </div>
                    <div className="bq-row-menu">
                      <button type="button" id={'bq-more-' + p._key} className="bq-row-more" aria-haspopup="menu" aria-expanded={menuKey === p._key}
                        aria-label={'Actions pour « ' + productName(p) + ' »'} onClick={() => setMenuKey(menuKey === p._key ? null : p._key)}>
                        <MoreHorizontal size={20} aria-hidden="true" />
                      </button>
                      {menuKey === p._key && (
                        <div className="bq-menu" role="menu">
                          <button type="button" role="menuitem" onClick={() => { document.getElementById('bq-more-' + p._key)?.focus(); setMenuKey(null); setFormProduct(p); }}>
                            <Pencil size={16} aria-hidden="true" /> Modifier
                          </button>
                          <button type="button" role="menuitem" className="danger" onClick={() => { document.getElementById('bq-more-' + p._key)?.focus(); setMenuKey(null); setActionError(''); setDeletingKey(p._key); }}>
                            <Trash2 size={16} aria-hidden="true" /> Supprimer
                          </button>
                        </div>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>
        )}

        {tab === 'commandes' && (
          <section className="bq-panel bq-orders" role="tabpanel" id="bq-panel-commandes" aria-labelledby="bq-tab-commandes">
            <p className="bq-orders-intro">Demandes WhatsApp et commandes reçues. Une demande ne confirme ni l’achat ni le paiement : renseignez chaque étape.</p>
            <OrdersList mode="seller" />
          </section>
        )}

        {tab === 'parametres' && (
          <section className="bq-panel" role="tabpanel" id="bq-panel-parametres" aria-labelledby="bq-tab-parametres">
            <fieldset className="bq-form bq-form-fields bq-settings" disabled={savingShop}>
              <div className="bq-logo-row">
                <div className="bq-logo-preview" aria-label="Aperçu du logo" role="img">
                  {logoPreview ? <SmartImage src={logoPreview} alt="" fill sizes="80px" style={{ objectFit: 'cover' }} /> : <Store size={28} strokeWidth={1.7} aria-hidden="true" />}
                </div>
                <div className="bq-logo-actions">
                  <span className="bq-pf-label">Logo de la boutique</span>
                  <input ref={logoInputRef} type="file" accept="image/*" onChange={onLogoChange} hidden aria-label="Choisir un logo" />
                  <button type="button" className="bq-chip" onClick={() => logoInputRef.current?.click()}>
                    <Camera size={16} aria-hidden="true" /> {logoPreview ? 'Changer le logo' : 'Ajouter un logo'}
                  </button>
                </div>
              </div>
              <label className="bq-pf-field">
                <span className="bq-pf-label">Nom de la boutique</span>
                <input type="text" maxLength={80} placeholder="Ex : Boutique Al-Baraka" value={shopName} onChange={(e) => editField(setShopName)(e.target.value)} />
              </label>
              <label className="bq-pf-field">
                <span className="bq-pf-label">Description</span>
                <textarea maxLength={600} rows={3} placeholder="Présentez votre boutique…" value={shopDesc} onChange={(e) => editField(setShopDesc)(e.target.value)} />
              </label>
              <label className="bq-pf-field">
                <span className="bq-pf-label">Téléphone / WhatsApp</span>
                <input type="tel" inputMode="tel" maxLength={20} placeholder="221770000000" value={shopPhone} onChange={(e) => editField(setShopPhone)(e.target.value)} />
              </label>
              <button type="button" className="bq-btn bq-save" onClick={saveShop}>
                {savingShop ? 'Enregistrement…' : 'Enregistrer la boutique'}
              </button>
              <p className="bq-saved" role="status">{shopSaved && !savingShop ? <><Check size={16} aria-hidden="true" /> Modifications enregistrées</> : ''}</p>
            </fieldset>
          </section>
        )}

        {deletingKey && <Modal className="bq-modal-overlay open" onClose={deleteBusy ? undefined : () => setDeletingKey(null)} label={'Supprimer « ' + productName(deleting) + ' »'}>
          <div className="bq-delete-dialog">
            <h2>Supprimer « {productName(deleting)} » ?</h2>
            <p>« {productName(deleting)} » sera retiré du marché.</p>
            {actionError && <p role="alert" className="view-feedback view-feedback-error">{actionError}</p>}
            <div className="bq-delete-actions">
              <button type="button" className="view-button" onClick={() => setDeletingKey(null)} disabled={deleteBusy}>Conserver</button>
              <button type="button" className="view-button view-button-danger" onClick={deleteProduct} disabled={deleteBusy}>{deleteBusy ? 'Suppression…' : 'Supprimer'}</button>
            </div>
          </div>
        </Modal>}
        {formProduct !== undefined && (
          <ProductForm
            product={formProduct}
            notify={notify}
            onClose={() => setFormProduct(undefined)}
            onSaved={() => {
              setFormProduct(undefined);
              loadStatus(true);
            }}
          />
        )}
        {toast}
      </div>
    );
  }

  return (
    <div className="container boutique-page">
      <Link href="/marche" className="back-btn" aria-label="Retour au marché">
        <ArrowLeft size={18} aria-hidden="true" /> Marché
      </Link>

      <div className="glass-panel">
        <h1 className="module-title"><Store size={26} className="title-icon" aria-hidden="true" /> Ma Boutique</h1>
        <p className="subtitle">Vendez vos produits sur le Marché Mystique.</p>

        {view === 'loading' && (
          <div className="bq-loading">
            <Spinner size={20} /> Chargement…
          </div>
        )}

        {view === 'error' && <ViewState kind="error" title="Boutique indisponible" description="Vos informations n’ont pas pu être chargées. Réessayez dans un instant."
          action={<button type="button" className="view-button" onClick={() => loadStatus()}>Réessayer</button>} />}

        {view === 'gate' && (
          <div>
            <p className="bq-intro">
              Pour ouvrir votre boutique, réglez l’abonnement de <strong>{BOUTIQUE_PLAN.price} FCFA par mois</strong>. Chaque
              boutique est liée à votre compte Google (un compte = une boutique unique).
            </p>
            <div className="bq-payment">
              <SubscriptionPlans plans={[BOUTIQUE_PLAN]} section="Boutique vendeur (Marché)" />
            </div>
            <p className="bq-note">
              Payez par Wave ou PI-SPI, puis envoyez votre justificatif sur WhatsApp. L’administration activera votre
              boutique après vérification. Pour prolonger, renouvelez chaque mois.
            </p>
            {seller && (
              <button type="button" className="bq-btn bq-back-shop" onClick={() => setView('shop')}>
                <ArrowLeft size={16} aria-hidden="true" /> Revenir à ma boutique
              </button>
            )}
          </div>
        )}
      </div>
      {toast}
    </div>
  );
}
