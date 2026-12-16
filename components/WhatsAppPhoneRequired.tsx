'use client';
// Écran « numéro WhatsApp obligatoire » (voir components/WhatsAppPhoneGate.tsx).
import { useState } from 'react';
import { MessageCircle, ExternalLink } from 'lucide-react';
import { apiPost } from '@/lib/api';
import { handleExternalLinkClick } from '@/lib/externalWindow';
import WhatsAppPhoneField, { type WhatsAppPhoneValue } from './WhatsAppPhoneField';
import './whatsapp-phone.css';

export default function PhoneRequiredScreen({ onDone, onSignOut }: { onDone: (phone: string) => void; onSignOut: () => void }) {
  const [value, setValue] = useState<WhatsAppPhoneValue | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const valid = !!value && value.ok;
  const waLink = value && value.ok ? value.waLink : '';

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!value || !value.ok || busy) return;
    setBusy(true); setError('');
    try {
      const res = await apiPost('account', { action: 'contact', phone: value.e164 });
      onDone(res.contact?.phone || value.e164);
    } catch (err) {
      setError((err as Error)?.message || 'Enregistrement impossible. Réessayez.');
      setBusy(false);
    }
  };

  return (
    <div className="wag-screen">
      <form className="wag-card" onSubmit={submit} noValidate aria-labelledby="wag-title">
        <span className="wag-icon" aria-hidden="true"><MessageCircle size={28} strokeWidth={2.2} /></span>
        <h1 id="wag-title">Votre numéro WhatsApp</h1>
        <p>
          Pour finaliser votre inscription, indiquez votre numéro WhatsApp. L’équipe ASRAR PRO l’utilise pour vous
          accompagner : activation de votre abonnement, réponses à vos questions et informations importantes.
        </p>
        <label className="wag-label" htmlFor="wag-phone">Numéro WhatsApp</label>
        <WhatsAppPhoneField id="wag-phone" disabled={busy} onChange={setValue} />

        <div className="wag-actions">
          <button type="submit" className="wag-primary" disabled={!valid || busy} aria-busy={busy}>
            {busy ? 'Enregistrement…' : 'Enregistrer et continuer'}
          </button>
          <a
            className="wag-test"
            href={waLink || '#'}
            target="_blank"
            rel="noopener noreferrer"
            aria-disabled={!waLink}
            onClick={(e) => { if (!waLink) { e.preventDefault(); return; } handleExternalLinkClick(e, waLink); }}
          >
            <ExternalLink size={17} strokeWidth={2.3} aria-hidden="true" /> Vérifier ce numéro sur WhatsApp
          </a>
        </div>
        {error && <p className="wag-error" role="alert">{error}</p>}
        <p className="wag-consent">
          En continuant, vous acceptez que l’administration d’ASRAR PRO vous contacte sur WhatsApp à ce numéro.
          Vous pourrez le modifier à tout moment dans « Mon compte ». <a href="/confidentialite.html">Politique de confidentialité</a>
        </p>
        <button type="button" className="wag-signout" onClick={onSignOut} disabled={busy}>Se déconnecter</button>
      </form>
    </div>
  );
}
