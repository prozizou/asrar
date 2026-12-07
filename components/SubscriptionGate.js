'use client';
// Portail « abonnement requis » — port de showSubscriptionGate(), en composant
// React contrôlé par AccessProvider. Aucune injection de <style>/DOM manuelle.
import { X, WifiOff } from 'lucide-react';
import Modal from './Modal';
import SubscriptionPlans from './SubscriptionPlans';

export default function SubscriptionGate({ open, reason, onClose }) {
  if (!open) return null;

  // reason === 'level' : l'utilisateur a déjà un abonnement actif, mais pas le
  // palier requis par ce module (Al Qalam / Géomancie → forfait 1 An uniquement).
  const isLevelGate = reason === 'level';
  // reason === 'network' : la vérification d'accès a expiré (connexion lente),
  // on ne SAIT PAS si l'utilisateur est abonné ou non — lui proposer de payer
  // serait trompeur pour un abonné existant. Message honnête + réessayer.
  const isNetworkGate = reason === 'network';

  if (isNetworkGate) {
    return (
      <Modal className="sg-overlay" onClose={onClose} label={isNetworkGate ? 'Connexion trop lente' : 'Abonnement'}>
        <div className="sg-box">
          <button type="button" aria-label="Fermer la fenêtre" className="sg-close" onClick={onClose}>
            <X size={20} strokeWidth={2.2} aria-hidden="true" />
          </button>
          <div className="sg-hero-icon"><WifiOff size={40} strokeWidth={1.8} aria-hidden="true" /></div>
          <h2>Connexion trop lente</h2>
          <p className="sg-sub">
            Impossible de vérifier votre accès pour le moment — vérifiez votre connexion et réessayez.
          </p>
          <button type="button" className="sg-card best" style={{ width: '100%', marginTop: 8 }} onClick={onClose}>
            Réessayer
          </button>
        </div>
      </Modal>
    );
  }

  return (
    <Modal className="sg-overlay subscription-sheet-overlay" onClose={onClose} label="Abonnement">
      <div className="sg-box subscription-dialog">
        <button type="button" aria-label="Fermer la fenêtre" className="sg-close" onClick={onClose}>
          <X size={20} strokeWidth={1.8} aria-hidden="true" />
        </button>
        <h2>{isLevelGate ? 'Forfait 1 An' : 'Votre abonnement'}</h2>
        {isLevelGate && (
          <p className="sg-sub">
            Ce module est réservé aux abonnés du forfait 1 An (45 000 FCFA). Passez à ce forfait, puis validez votre demande sur WhatsApp.
          </p>
        )}
        <SubscriptionPlans />
      </div>
    </Modal>
  );
}
