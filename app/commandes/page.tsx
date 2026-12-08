'use client';
import { Suspense } from 'react';
import Link from 'next/link';
import PageHeader from '@/components/PageHeader';
import ViewState from '@/components/ViewState';
import OrdersList from '@/components/OrdersList';
import { useSearchParams } from 'next/navigation';
import '../compte/compte.css';

function OrdersContent() {
  const mode = useSearchParams()?.get('vue');
  const seller = mode === 'boutique', administrator = mode === 'administration';
  return <main className="account-page container page-shell">
    <PageHeader eyebrow="Marché" title={administrator ? 'Suivi des commandes — administration' : seller ? 'Demandes reçues par ma boutique' : 'Mes demandes et commandes'} description="Une demande WhatsApp ne confirme ni l’achat ni le paiement. La boutique renseigne ensuite chaque étape." />
    <nav className="orders-nav" aria-label="Historique des commandes"><Link className="view-button view-button-secondary" aria-current={!seller && !administrator ? "page" : undefined} href="/commandes">Mes demandes</Link><Link className="view-button view-button-secondary" aria-current={seller ? "page" : undefined} href="/commandes?vue=boutique">Demandes reçues</Link><Link className="view-button view-button-secondary" href="/compte">Mon compte</Link></nav>
    <OrdersList key={mode || 'buyer'} mode={administrator ? 'admin' : seller ? 'seller' : 'buyer'} />
  </main>;
}
export default function CommandesPage() { return <Suspense fallback={<main className="container page-shell"><ViewState kind="loading" title="Chargement de vos demandes" /></main>}><OrdersContent /></Suspense>; }
