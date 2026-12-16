import type { Metadata } from 'next';
import PublicShell from '../PublicShell';
import InstallerSteps from '@/components/InstallerSteps';

export const metadata: Metadata = {
  title: 'Installer l’application — ASRAR PRO',
  description: 'Installez ASRAR PRO sur votre écran d’accueil : Android, iPhone et ordinateur.',
  alternates: { canonical: '/decouvrir/installer' },
};

export default function InstallerPage() {
  return (
    <PublicShell>
      <article className="pub-text">
        <h1>Installer ASRAR PRO</h1>
        <p className="pub-lead">
          ASRAR PRO s’installe directement depuis le site, sur Android, iPhone et ordinateur : même compte, mêmes
          contenus, sans passer par une boutique d’applications.
        </p>
        <InstallerSteps />
      </article>
    </PublicShell>
  );
}
