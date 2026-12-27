'use client';
// Coquille applicative partagée : auth + accès, montés une seule fois pour
// TOUTES les pages (là où l'ancien site rechargeait firebase, theme.js,
// share.js… dans le <head> de chacune des 17 pages). Le thème clair/sombre se
// pilote désormais depuis le drawer de l'accueil (components/AppDrawer.js).
import AuthProvider from './AuthProvider';
import AccessProvider from './AccessProvider';
import PendingDeepLink from './PendingDeepLink';
import ActivityTracker from './ActivityTracker';
import AndroidBackHandler from './AndroidBackHandler';
import DiagnosticMonitor from './DiagnosticMonitor';
import NoCopyGuard from './NoCopyGuard';
import WhatsAppPhoneGate from './WhatsAppPhoneGate';
import PushPermissionBanner from './PushPermissionBanner';
import ReferralNudge from './ReferralNudge';
import { usePathname } from 'next/navigation';
import { isPublicPath } from '@/lib/publicPages';

export default function Providers({ children }) {
  // Pages publiques (app/decouvrir) : ni connexion, ni accès.
  if (isPublicPath(usePathname())) return children;
  return (
    <>
    {/* Hors d'AuthProvider : le bouton retour Android agit aussi sur l'écran de connexion. */}
    <AndroidBackHandler />
    <DiagnosticMonitor />
    <NoCopyGuard />
    <AuthProvider>
      <ActivityTracker />
      {/* Numéro WhatsApp obligatoire avant d'entrer dans l'app. */}
      <WhatsAppPhoneGate>
        <AccessProvider>
            <PendingDeepLink />
            <PushPermissionBanner />
            {/* Partage du lien de parrainage, jusqu'à 100 filleuls. */}
            <ReferralNudge />
            {children}
        </AccessProvider>
      </WhatsAppPhoneGate>
    </AuthProvider>
    </>
  );
}
