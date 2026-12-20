import type { Metadata } from 'next';
import PublicShell from '../PublicShell';
import ApkBridgeSteps from '@/components/ApkBridgeSteps';

// Servie sur asrarpro.com (sans « www ») pour l'ancien APK : voir
// lib/pwaMigration.js (BRIDGE_*) et next.config.mjs.
export const metadata: Metadata = {
  title: 'Passer à la nouvelle ASRAR PRO',
  description: 'Deux étapes pour passer de l’ancienne application Android à la nouvelle ASRAR PRO.',
  robots: { index: false },
};

export default function PasserAuWebPage() {
  return (
    <PublicShell>
      <article className="pub-text">
        <h1>Passer à la nouvelle ASRAR PRO</h1>
        <p className="pub-lead">Deux étapes, une minute. Vous gardez votre compte, vos contenus et vos abonnements.</p>
        <ApkBridgeSteps />
      </article>
    </PublicShell>
  );
}
