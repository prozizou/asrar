'use client';
// Numéro WhatsApp OBLIGATOIRE après la connexion (demande : « exiger l'entrée
// du numéro de téléphone à tout utilisateur pour que l'administration puisse
// capter les gens et interagir avec eux sur WhatsApp »). La session se fait
// par e-mail (Google) : tant que le serveur n'a pas de numéro valide pour ce
// compte (RTDB user_contacts/{uid}), cet écran remplace l'application.
//
// - Numéro connu localement (déjà saisi sur cet appareil) : l'app s'affiche
//   tout de suite, la vérification serveur se fait en arrière-plan.
// - Erreur réseau à la vérification : l'app s'affiche quand même (on ne bloque
//   pas un membre hors ligne) ; la question revient au prochain lancement.
// - Le bouton « Vérifier sur WhatsApp » ouvre wa.me/<numéro> : WhatsApp
//   indique aussitôt si le numéro n'a pas de compte WhatsApp.
import { useCallback, useEffect, useState } from 'react';
import dynamic from 'next/dynamic';
import { apiPost } from '@/lib/api';
import { useAuth } from './AuthProvider';
import { readWhatsAppContact, writeWhatsAppContact, contactNeedsCheck, markContactChecked } from '@/lib/whatsappContactCache';

// Chargé à la demande : la validation par pays (libphonenumber-js) n'alourdit
// pas l'app pour les membres qui ont déjà donné leur numéro.
const Loader = () => (
  <div id="asrar-loader">
    <div className="asrar-spinner" />
    <span className="asrar-loader-text">Chargement…</span>
  </div>
);
const PhoneRequiredScreen = dynamic(() => import('./WhatsAppPhoneRequired'), { ssr: false, loading: Loader });

const readCache = (uid: string) => readWhatsAppContact(uid);
const writeCache = (uid: string, phone: string | null) => writeWhatsAppContact(uid, phone);

type Contact = { phone: string; display: string; country: string } | null;

export default function WhatsAppPhoneGate({ children }: { children: React.ReactNode }) {
  const { user, signOut } = useAuth() as unknown as { user: { uid: string } | null; signOut: () => Promise<void> };
  const uid = user?.uid || '';
  // 'ok' : app affichée ; 'needed' : écran obligatoire ; 'checking' : attente.
  const [state, setState] = useState<'checking' | 'ok' | 'needed'>(() => (uid && readCache(uid) ? 'ok' : 'checking'));
  const [revoked, setRevoked] = useState(false);

  useEffect(() => {
    if (!uid) return;
    // Numéro confirmé récemment : pas de requête à l'ouverture (voir lib/whatsappContactCache.js).
    if (!contactNeedsCheck(uid)) { setState('ok'); return; }
    let alive = true;
    apiPost('account', { action: 'contact-get' })
      .then((res: { contact: Contact; revoked?: { at: number } }) => {
        if (!alive) return;
        setRevoked(!res.contact?.phone && !!res.revoked);
        writeCache(uid, res.contact?.phone || null);
        if (res.contact?.phone) markContactChecked(uid);
        setState(res.contact?.phone ? 'ok' : 'needed');
      })
      .catch(() => { if (alive) setState((s) => (s === 'checking' ? 'ok' : s)); });
    return () => { alive = false; };
  }, [uid]);

  const done = useCallback((phone: string) => { writeCache(uid, phone); markContactChecked(uid); setState('ok'); }, [uid]);

  if (state === 'ok' || !uid) return <>{children}</>;
  if (state === 'checking') return <Loader />;
  return <PhoneRequiredScreen onDone={done} onSignOut={() => void signOut()} revoked={revoked} />;
}
