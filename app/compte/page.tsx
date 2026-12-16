'use client';
import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import PageHeader from '@/components/PageHeader';
import ViewState from '@/components/ViewState';
import { useAuth } from '@/components/AuthProvider';
import { apiPost } from '@/lib/api';
import { forgetRegistration } from '@/lib/registrationThrottle';
import { ensureNativePushRegistration } from '@/lib/fcmNative';
import { SUB_PLANS } from '@/lib/plans';
import ModalUntyped from '@/components/Modal';
import './compte.css';
import SubscriptionPlans from '@/components/SubscriptionPlans';
import { handleExternalLinkClick } from '@/lib/externalWindow';
import WhatsAppPhoneField, { type WhatsAppPhoneValue } from '@/components/WhatsAppPhoneField';
import { waMeLink } from '@/lib/whatsappPhone';
const Modal = ModalUntyped as any;
const subscriptionContact = '/api/wa?text=Je%20souhaite%20v%C3%A9rifier%20ou%20renouveler%20mon%20abonnement%20ASRAR%20PRO.';
const REQUEST_LABELS: Record<string, string> = { pending: 'En attente', processing: 'En cours', completed: 'Traitement clôturé', rejected: 'Demande refusée' };
const date = (value: number | string) => new Date(value).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });

export default function ComptePage() {
  const { user, signOut } = useAuth() as any;
  const [data, setData] = useState<any>(null), [error, setError] = useState(''), [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false), [reauth, setReauth] = useState(false), [confirm, setConfirm] = useState(false);
  const [email, setEmail] = useState(''), [name, setName] = useState(''), [waPhone, setWaPhone] = useState('');
  const [contactEdit, setContactEdit] = useState(false), [contactValue, setContactValue] = useState<WhatsAppPhoneValue | null>(null);
  const [requests, setRequests] = useState<any[]>([]), [responses, setResponses] = useState<Record<string, string>>({});
  const load = useCallback(async () => {
    try { const value = await apiPost('account'); setData(value); setName(value.account.name); setWaPhone(value.settings.whatsapp?.phone || value.contact?.phone || ''); setError(''); }
    catch (e: any) { setError(e.message); setReauth(e.status === 401); }
  }, []);
  useEffect(() => { void load(); }, [load]);
  const loadRequests = useCallback(async () => {
    try { setRequests((await apiPost('account', { action: 'privacy-list' })).items); }
    catch (e: any) { setError(e.message); }
  }, []);
  useEffect(() => { if (data?.subscription.admin) void loadRequests(); }, [data?.subscription.admin, loadRequests]);
  const act = async (work: () => Promise<void>) => {
    setBusy(true); setError(''); setMessage('');
    try { await work(); }
    catch (e: any) { setError(e.message || 'Action indisponible. Réessayez.'); setReauth(e.status === 401); if (e.status === 401) setConfirm(false); }
    finally { setBusy(false); }
  };
  const saveSettings = (analytics: boolean, pushEnabled: boolean) => act(async () => {
    await apiPost('account', { action: 'settings', analytics, pushEnabled });
    // Le serveur retire ou réautorise les appareils : le prochain enregistrement
    // automatique doit repartir (lib/registrationThrottle.js).
    forgetRegistration(typeof localStorage !== 'undefined' ? localStorage : null, 'fcm');
    forgetRegistration(typeof localStorage !== 'undefined' ? localStorage : null, 'web');
    if (pushEnabled) void ensureNativePushRegistration().catch(() => {});
    await load(); setMessage('Vos préférences sont enregistrées.');
  });
  const saveWhatsApp = (enabled: boolean) => act(async () => {
    await apiPost('account', { action: 'whatsapp', enabled, phone: waPhone });
    await load(); setMessage(enabled ? 'Vous recevrez vos notifications sur WhatsApp, de la part d’ASRAR PRO.' : 'Notifications WhatsApp désactivées.');
  });
  // Numéro WhatsApp obligatoire (components/WhatsAppPhoneGate.tsx) : même
  // validation par pays, même enregistrement (user_contacts/{uid}).
  const saveContact = () => act(async () => {
    if (!contactValue || !contactValue.ok) return;
    const res = await apiPost('account', { action: 'contact', phone: contactValue.e164 });
    try { if (user?.uid && res.contact?.phone) localStorage.setItem('asrar_wa_contact:' + user.uid, res.contact.phone); } catch {}
    setContactEdit(false); await load(); setMessage('Votre numéro WhatsApp est enregistré.');
  });
  const exportData = () => act(async () => {
    const value = await apiPost('account', { action: 'export' });
    const url = URL.createObjectURL(new Blob([JSON.stringify(value, null, 2)], { type: 'application/json' }));
    const anchor = document.createElement('a'); anchor.href = url; anchor.download = 'asrar-mes-donnees.json';
    document.body.appendChild(anchor); anchor.click(); anchor.remove(); setTimeout(() => URL.revokeObjectURL(url), 1000);
    setMessage(value.truncated ? 'Export partiel téléchargé. Demandez un export complet pour obtenir les historiques complémentaires.' : 'Vos données disponibles ont été téléchargées.');
  });
  const privacy = (kind: string) => act(async () => {
    const result = await apiPost('account', { action: 'request-privacy', kind });
    setConfirm(false); setEmail(''); await load();
    setMessage(result.request.kind === kind ? 'Votre demande est enregistrée et sera examinée par l’administration.' : 'Une autre demande est déjà en cours.');
  });
  const subscription = data?.subscription;
  const plan = SUB_PLANS.find((p) => p.level === subscription?.level);
  const pending = data?.privacyRequest && ['pending', 'processing'].includes(data.privacyRequest.status);
  return <main className="account-page container page-shell">
    <PageHeader eyebrow="Votre espace personnel" title="Mon compte" description="Votre accès, vos préférences et vos données au même endroit." />
    {error && <ViewState kind="error" compact title={data ? "Action non confirmée" : "Compte indisponible"} description={error} action={<button className="view-button" onClick={load} disabled={busy}>Réessayer</button>} />}
    {message && <p role="status" className="account-success">{message}</p>}
    {reauth && <button className="view-button" onClick={signOut}>Se reconnecter pour confirmer mon identité</button>}
    {!data && !error && <ViewState kind="loading" title="Chargement de votre compte" description="Nous récupérons votre accès et vos préférences." />}
    {data && <div className="account-grid">
      <section className="account-card" aria-labelledby="account-identity"><h2 id="account-identity">Identité</h2><p>{data.account.email}</p>
        <form onSubmit={(e) => { e.preventDefault(); void act(async () => { await apiPost('account', { action: 'profile', name }); await user?.reload(); await load(); setMessage('Votre nom a été mis à jour.'); }); }}>
          <label htmlFor="account-name">Nom affiché</label><input id="account-name" disabled={busy} value={name} maxLength={80} required onChange={(e) => setName(e.target.value)} />
          <button disabled={busy}>Enregistrer mon nom</button>
        </form>
        <div className="account-wa-contact">
          <label htmlFor="account-wa-contact">Numéro WhatsApp</label>
          {!contactEdit && data.contact
            ? <p><a href={waMeLink(data.contact.phone)} target="_blank" rel="noopener noreferrer" onClick={(e) => handleExternalLinkClick(e, waMeLink(data.contact.phone))}>{data.contact.display}</a></p>
            : <form onSubmit={(e) => { e.preventDefault(); void saveContact(); }}>
                <WhatsAppPhoneField id="account-wa-contact" initialPhone={data.contact?.phone} initialCountry={data.contact?.country} disabled={busy} onChange={setContactValue} />
                <button disabled={busy || !contactValue?.ok}>Enregistrer mon numéro</button>
              </form>}
          {!contactEdit && data.contact && <button type="button" className="account-secondary" disabled={busy} onClick={() => setContactEdit(true)}>Modifier mon numéro</button>}
          <p className="account-muted">L’administration d’ASRAR PRO peut vous contacter sur WhatsApp à ce numéro.</p>
        </div>
        <p className="account-muted">Compte créé le {data.account.createdAt ? date(data.account.createdAt) : 'date indisponible'}.</p>
        <button className="account-secondary" onClick={signOut}>Me déconnecter</button>
      </section>
      <section className="account-card" aria-labelledby="account-subscription"><h2 id="account-subscription">Mon abonnement</h2>
        <strong className="account-plan">{subscription.admin ? 'Administrateur' : subscription.vip ? 'Accès VIP' : subscription.allowed ? plan ? 'Forfait ' + plan.dur : 'Accès activé' : subscription.lastExpiresAt ? 'Abonnement expiré' : 'Aucun abonnement actif'}</strong>
        {subscription.expiresAt ? <p>Échéance : <time dateTime={new Date(subscription.expiresAt).toISOString()}>{date(subscription.expiresAt)}</time></p> : subscription.allowed ? <p>Accès sans échéance enregistrée.</p> : subscription.lastExpiresAt ? <p>Dernière échéance : {date(subscription.lastExpiresAt)}</p> : null}
        <p>Votre abonnement donne accès à tous les modules. Les achats du Marché sont indépendants de cet abonnement.</p>
        {!subscription.admin && !subscription.vip && <details className="account-subscription-plans"><summary>Choisir ou renouveler mon abonnement</summary><SubscriptionPlans /></details>}
        <Link className="account-button" href="/commandes">Mes demandes et commandes</Link>
        {!subscription.admin && !subscription.vip && <a className="account-button account-secondary" href={subscriptionContact} onClick={(e) => handleExternalLinkClick(e, subscriptionContact)}>Contacter l’assistance pour mon abonnement</a>}
      </section>
      <section className="account-card" aria-labelledby="account-preferences"><h2 id="account-preferences">Mes préférences</h2>
        <p className="account-muted">Votre activité dans l’application (connexions avec pays et heure, pages ouvertes, actions) est enregistrée et consultable par l’administration d’ASRAR PRO. Voir la politique de confidentialité.</p>
        <label className="account-toggle"><input type="checkbox" checked={data.settings.pushEnabled} disabled={busy} onChange={(e) => void saveSettings(data.settings.analytics, e.target.checked)} /> Autoriser les notifications sur mes appareils</label>
        <p className="account-muted">Désactiver retire vos appareils enregistrés. Après réactivation, reconnectez l’appareil pour le réabonner. L’historique reste disponible dans l’application.</p>
        {data.settings.whatsapp?.available && <form className="account-whatsapp" onSubmit={(e) => { e.preventDefault(); void saveWhatsApp(true); }}>
          <h3>Notifications WhatsApp</h3>
          <p className="account-muted">Le compte WhatsApp officiel d’ASRAR PRO vous prévient de ce qui vous concerne directement : réponses à vos demandes, demandes reçues par votre boutique, commandes, messages de vos Zikr… Les annonces générales restent dans l’application.</p>
          <label htmlFor="account-whatsapp-phone">Numéro WhatsApp (format international)</label>
          <input id="account-whatsapp-phone" type="tel" inputMode="tel" autoComplete="tel" placeholder="+221770000000" disabled={busy} value={waPhone} maxLength={20} onChange={(e) => setWaPhone(e.target.value)} />
          {data.settings.whatsapp.enabled
            ? <p className="account-muted">Activé pour le {data.settings.whatsapp.phone}.</p>
            : null}
          <button disabled={busy || waPhone.trim().length < 8}>{data.settings.whatsapp.enabled ? 'Mettre à jour mon numéro' : 'Recevoir mes notifications sur WhatsApp'}</button>
          {data.settings.whatsapp.enabled && <button type="button" className="account-secondary" disabled={busy} onClick={() => void saveWhatsApp(false)}>Désactiver les notifications WhatsApp</button>}
        </form>}
      </section>
      <section className="account-card" aria-labelledby="account-data"><h2 id="account-data">Mes données personnelles</h2>
        <a className="account-button account-secondary" href="/confidentialite.html">Politique de confidentialité</a>
        <p>Téléchargez les informations disponibles sur votre compte, votre abonnement, vos commandes, vos préférences et vos notifications.</p>
        <button disabled={busy} onClick={exportData}>Télécharger mes données disponibles</button>
        <button className="account-secondary" disabled={busy || pending} onClick={() => void privacy('export')}>Demander un export complet</button>
        <p className="account-muted">Les contenus partagés et historiques complémentaires sont examinés par l’administration sur demande.</p>
        <button className="account-danger" disabled={busy || pending} onClick={() => setConfirm(true)}>Demander la suppression de mon compte</button>
        <p>Une demande de suppression n’efface pas immédiatement votre compte. Il reste actif pendant son examen.</p>
        {data.privacyRequest && <div className="account-request"><strong>{data.privacyRequest.kind === 'delete' ? 'Suppression du compte' : 'Export complet'} : {REQUEST_LABELS[data.privacyRequest.status] || data.privacyRequest.status}</strong><p>Demande du {date(data.privacyRequest.requestedAt)}.</p>{data.privacyRequest.response && <p>Réponse : {data.privacyRequest.response}</p>}</div>}
      </section>
      {subscription.admin && <section className="account-card account-wide" aria-labelledby="privacy-admin"><h2 id="privacy-admin">Demandes de données à traiter</h2><Link href="/commandes?vue=administration">Suivi des commandes</Link><button disabled={busy} onClick={loadRequests}>Actualiser les demandes</button>
        <p>Vérifiez et effectuez le traitement avant de le clôturer. Ce formulaire enregistre votre réponse ; il ne supprime pas les données à votre place.</p>
        {requests.length === 0 && <p>Aucune demande en attente.</p>}
        {requests.map((request) => <article key={request.uid} className="account-request"><strong>{request.email} — {request.kind === 'delete' ? 'Suppression' : 'Export complet'}</strong><p>{REQUEST_LABELS[request.status]} · {date(request.requestedAt)}</p>
          <label htmlFor={'reply-' + request.uid}>Réponse à la personne</label><textarea id={'reply-' + request.uid} value={responses[request.uid] || ''} maxLength={1000} onChange={(e) => setResponses({ ...responses, [request.uid]: e.target.value })} />
          {['processing', 'completed', 'rejected'].map((status) => <button key={status} disabled={busy || (responses[request.uid] || '').trim().length < 3} onClick={() => void act(async () => { await apiPost('account', { action: 'privacy-update', uid: request.uid, status, note: responses[request.uid] }); await loadRequests(); })}>{status === 'processing' ? 'Prendre en charge' : status === 'completed' ? 'Clôturer le traitement' : 'Refuser avec explication'}</button>)}
        </article>)}
      </section>}
    </div>}
    {confirm && <Modal className="account-modal" label="Demander la suppression du compte" onClose={() => { if (!busy) setConfirm(false); }}><section className="account-card"><h2>Demander la suppression du compte</h2><p>Cette action enregistre une demande auprès de l’administration. Votre compte n’est pas effacé immédiatement.</p><label htmlFor="confirm-account-email">Saisissez votre adresse e-mail pour confirmer</label><input id="confirm-account-email" disabled={busy} type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="off" />
      <button className="account-danger" disabled={busy || email.trim().toLowerCase() !== data.account.email.toLowerCase()} onClick={() => void privacy('delete')}>Envoyer ma demande de suppression</button><button className="account-secondary" disabled={busy} onClick={() => setConfirm(false)}>Annuler</button>{error && <p role="alert" className="account-modal-error">{error}</p>}</section></Modal>}
  </main>;
}
