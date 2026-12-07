'use client';
// Contexte d'accès (paywall) — remplace le cache global _accessStatus + les
// fonctions ensureAccess()/getSubscriptionLevel() éparpillées. Le portail
// d'abonnement est rendu ici et piloté par un simple état React.
// Aucune publicité : l'accès aux modules passe uniquement par l'abonnement.
import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { checkAccess, levelFromStatus, isAccessCacheValid } from '@/lib/access';
import { useAuth } from './AuthProvider';
import SubscriptionGate from './SubscriptionGate';
import SubscriptionExpiryBanner from './SubscriptionExpiryBanner';

const AccessCtx = createContext(null);
export const useAccess = () => useContext(AccessCtx);

export default function AccessProvider({ children }) {
  const { user, loading: authLoading } = useAuth();
  const cacheAt = useRef(0);
  const cache = useRef(null); // équivalent de _accessStatus (cache borné à 60 s)
  const [gateOpen, setGateOpen] = useState(false);
  const actionBusy = useRef(false), userRef = useRef(user);
  const sessionVersion = useRef(0);
  userRef.current = user;
  const [gateReason, setGateReason] = useState(null); // null | 'level' | 'network'
  const [allowed, setAllowed] = useState(null); // null = inconnu, true/false = résolu
  // Abonnement réellement valide (nom historique, du temps des publicités).
  // null = inconnu.
  const [adFree, setAdFree] = useState(null);
  const [expiresAt, setExpiresAt] = useState(null); // pour SubscriptionExpiryBanner
  // ensureAccess() en attente de la fermeture du portail : résolu false.
  const pendingGate = useRef(null);

  const settleGate = useCallback((result) => {
    const resolve = pendingGate.current;
    pendingGate.current = null;
    if (resolve) resolve(result);
  }, []);

  const openGate = useCallback((reason) => {
    settleGate(false);
    setGateReason(reason || null);
    setGateOpen(true);
  }, [settleGate]);
  const closeGate = useCallback(() => {
    setGateOpen(false);
    settleGate(false);
  }, [settleGate]);

  // Résout l'accès SANS ouvrir le portail (verrouillage passif : cartes « nom
  // seul » tant que l'abonnement n'est pas confirmé). Met à jour `allowed`.
  const refreshAccess = useCallback(async () => {
    if (!user) {
      setAllowed(false);
      setAdFree(false);
      return false;
    }
    const cached = isAccessCacheValid(cache.current, cacheAt.current) ? cache.current : null;
    const status = cached || (await checkAccess(user));
    // Ne met en cache QUE le résultat d'une lecture réussie — cf. ensureAccess.
    if (!status.unavailable) {
      cache.current = status;
      if (!cached) cacheAt.current = Date.now();
    }
    setAllowed(status.allowed);
    if (!status.unavailable) setAdFree(!!status.adFree);
    setExpiresAt(status.expiresAt ?? null);
    return status.allowed;
  }, [user]);

  // Rappel d'expiration (SubscriptionExpiryBanner) : contrairement à
  // ensureAccess/refreshAccess (appelés à la demande par chaque module), il
  // doit s'afficher partout — un seul contrôle par connexion, ici, garantit
  // qu'il ne dépend pas de la page ouverte en premier.
  useEffect(() => {
    cache.current = null;
    cacheAt.current = 0;
    setAllowed(null);
    setAdFree(user || authLoading ? null : false);
    if (user) refreshAccess().catch(() => {});
  }, [user, authLoading, refreshAccess]);

  // Vérifie l'accès à la demande. Résout true si autorisé (et si `minLevel`
  // est fourni, si le palier de l'utilisateur l'atteint). Sinon ouvre le
  // portail d'abonnement (avec un motif adapté) et résout false à sa
  // fermeture. Le cache expire après 60 s. Une panne réseau/serveur n'est
  // jamais mise en cache comme un refus d'abonnement ; l'utilisateur peut
  // réessayer.
  const ensureAccess = useCallback(async (minLevel = 0) => {
    if (actionBusy.current || !user) return false;
    actionBusy.current = true;
    const session = sessionVersion.current;
    try {
      let status = isAccessCacheValid(cache.current, cacheAt.current) ? cache.current : null;
      if (!status) {
        status = await checkAccess(user);
        if (sessionVersion.current !== session || userRef.current?.uid !== user.uid) return false;
        if (!status.unavailable) { cache.current = status; cacheAt.current = Date.now(); setAdFree(!!status.adFree); }
      }
      if (status.unavailable) { openGate('network'); return false; }
      if (status.allowed && (!minLevel || (status.level || 0) >= minLevel)) return true;
      return await new Promise((resolve) => {
        openGate(status.allowed && minLevel ? 'level' : null);
        pendingGate.current = resolve;
      });
    } catch {
      openGate('network');
      return false;
    } finally { actionBusy.current = false; }
  }, [user, openGate]);

  useEffect(() => () => {
    sessionVersion.current += 1;
    pendingGate.current?.(false); pendingGate.current = null;
  }, [user?.uid]);

  const getLevel = useCallback(() => levelFromStatus(cache.current), []);
  // Vide le cache ET redéclenche tout de suite le contrôle (ex. après un
  // parrainage redeem qui prolonge l'abonnement) — sans ça, la bannière
  // d'expiration restait sur l'ancienne date jusqu'au prochain rechargement
  // de page, malgré un abonnement déjà prolongé côté serveur.
  const invalidate = useCallback(() => {
    cache.current = null;
    refreshAccess().catch(() => {});
  }, [refreshAccess]);

  return (
    <AccessCtx.Provider value={{ ensureAccess, getLevel, openGate, closeGate, invalidate, allowed, adFree, refreshAccess }}>
      {/* Avant {children} : en flux normal (voir .expiry-banner), doit apparaître
          au-dessus de tout, pas se glisser derrière le contenu de la page. */}
      <SubscriptionExpiryBanner expiresAt={expiresAt} />
      {children}
      <SubscriptionGate open={gateOpen} reason={gateReason} onClose={closeGate} />
    </AccessCtx.Provider>
  );
}
