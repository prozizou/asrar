'use client';
// Onglet « Discussions » : liste (non-lus, dernier message), recherche
// globale (comptes, groupes/chaînes publics, publications) et création.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Plus, Search, Users, Megaphone, UserPlus, Link2, MessagesSquare, Lock, Globe, BellOff, X, Gift, Share2 } from 'lucide-react';
import { REFERRAL_REWARD_EVERY, REFERRAL_REWARD_DAYS, isOnline } from '@/lib/asrarChat/logic';
import { lastSeenLabel } from '@/lib/asrarChat/presence';
import { ac } from '@/lib/asrarChat/client';
import { subscribeInbox, subscribeTypingRaw, freshTyping, typingLabel } from '@/lib/asrarChat/live';
import { startVisiblePolling } from '@/lib/visiblePolling';
import { useAc } from './context';
import { Avatar, Loading, ErrorState, Empty, Sheet, timeShort, PostCard } from './ui';
import { ReferralShareSheet } from './referral';

const BANNER_KEY = 'ac-referral-banner-1';
const FILTER_KEY = 'ac-chats-filter';

// Onglets de la liste : discussions privées, groupes et chaînes séparés
// (toujours du plus récent au plus ancien), avec le nombre de non-lus.
type Filter = 'all' | 'dm' | 'group' | 'channel';
const FILTERS: { id: Filter; label: string; empty: string }[] = [
  { id: 'all', label: 'Toutes', empty: '' },
  { id: 'dm', label: 'Privées', empty: 'Aucune discussion privée. Écrivez à quelqu’un avec le bouton +.' },
  { id: 'group', label: 'Groupes', empty: 'Aucun groupe. Créez-en un ou rejoignez-en un depuis l’Explorer.' },
  { id: 'channel', label: 'Chaînes', empty: 'Aucune chaîne. Abonnez-vous à une chaîne depuis l’Explorer.' },
];
const matches = (c: any, f: Filter) => f === 'all' || c.type === f;

// Annonce de l'avantage du partage (masquable, mémorisée sur l'appareil).
// Un appui ouvre « Partager mon lien » (réseaux sociaux).
function ReferralBanner({ onOpen }: { onOpen: () => void }) {
  const [hidden, setHidden] = useState(true);
  useEffect(() => { try { setHidden(localStorage.getItem(BANNER_KEY) === 'hidden'); } catch { setHidden(false); } }, []);
  if (hidden) return null;
  const close = () => { setHidden(true); try { localStorage.setItem(BANNER_KEY, 'hidden'); } catch { /* stockage indisponible */ } };
  return (
    <aside className="ac-reward-banner" aria-label="Premium offert">
      <button type="button" className="ac-reward-open" onClick={onOpen}>
        <Gift size={22} aria-hidden="true" />
        <p>
          <strong>{Math.round(REFERRAL_REWARD_DAYS / 30)} mois de Premium offerts</strong>
          Partagez le lien de vos groupes : à {REFERRAL_REWARD_EVERY} personnes amenées, votre Premium est offert.
          <span className="ac-reward-cta"><Share2 size={15} aria-hidden="true" /> Partager mon lien</span>
        </p>
      </button>
      <button type="button" className="ac-icon-btn" aria-label="Masquer l’annonce" onClick={close}><X size={16} /></button>
    </aside>
  );
}

export default function Chats() {
  const { me, openChat } = useAc();
  const [convs, setConvs] = useState<any[] | null>(null);
  const [error, setError] = useState('');
  const [q, setQ] = useState('');
  const [creating, setCreating] = useState<null | 'menu' | 'dm' | 'group' | 'channel' | 'join'>(null);
  const [sharing, setSharing] = useState(false);
  const [filter, setFilterState] = useState<Filter>('all');
  useEffect(() => {
    try { const f = localStorage.getItem(FILTER_KEY) as Filter | null; if (f && FILTERS.some((x) => x.id === f)) setFilterState(f); } catch { /* stockage indisponible */ }
  }, []);
  const setFilter = (f: Filter) => { setFilterState(f); try { localStorage.setItem(FILTER_KEY, f); } catch { /* stockage indisponible */ } };
  // Chaînes : onglet affiché seulement si l'on en suit une (ou s'il est choisi).
  const tabs = FILTERS.filter((f) => f.id !== 'channel' || filter === 'channel' || convs?.some((c) => c.type === 'channel'));
  const shown = (convs || []).filter((c) => matches(c, filter)).sort((a, b) => (b.lastAt || 0) - (a.lastAt || 0));
  const unreadOf = (f: Filter) => (convs || []).filter((c) => matches(c, f)).reduce((n, c) => n + (c.unread > 0 ? 1 : 0), 0);

  const load = useCallback(async () => {
    try { setConvs((await ac('conv.list')).convs); setError(''); }
    catch (e: any) { setError(e.message); }
  }, []);
  useEffect(() => startVisiblePolling(load, 30000), [load]);
  useEffect(() => subscribeInbox(me.uid, load), [me.uid, load]);
  const typing = useInboxTyping(convs, me.uid);

  return (
    <section className="ac-tab" aria-label="Discussions">
      <div className="ac-search">
        <Search size={18} aria-hidden="true" />
        <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Rechercher personnes, groupes, publications" aria-label="Recherche globale" />
        {q && <button type="button" className="ac-icon-btn" aria-label="Effacer" onClick={() => setQ('')}><X size={16} /></button>}
      </div>
      {q.trim().length < 2 && convs && convs.length > 0 && (
        <div className="ac-conv-tabs" role="tablist" aria-label="Type de discussion">
          {tabs.map((f) => {
            const n = unreadOf(f.id);
            return (
              <button key={f.id} type="button" role="tab" id={'ac-filter-' + f.id} aria-selected={filter === f.id} aria-controls="ac-conv-list"
                className={filter === f.id ? 'on' : ''} onClick={() => setFilter(f.id)}>
                {f.label}{n > 0 && <span className="ac-filter-badge" aria-label={`${n} non lue${n > 1 ? 's' : ''}`}>{n > 99 ? '99+' : n}</span>}
              </button>
            );
          })}
        </div>
      )}
      {q.trim().length < 2 && filter !== 'dm' && convs?.some((c) => c.type !== 'dm') && <ReferralBanner onOpen={() => setSharing(true)} />}
      {q.trim().length >= 2 ? <GlobalSearch q={q.trim()} /> : convs === null ? (error ? <ErrorState error={error} onRetry={load} /> : <Loading />) : convs.length === 0 ? (
        <Empty icon={MessagesSquare} title="Aucune discussion">Écrivez à un vendeur, créez un groupe ou rejoignez une chaîne depuis l’Explorer.</Empty>
      ) : shown.length === 0 ? (
        <div id="ac-conv-list" role="tabpanel" aria-labelledby={'ac-filter-' + filter}><Empty icon={filter === 'dm' ? UserPlus : filter === 'channel' ? Megaphone : Users} title="Rien ici pour l’instant">{FILTERS.find((f) => f.id === filter)?.empty}</Empty></div>
      ) : (
        <ul className="ac-list" id="ac-conv-list" role="tabpanel" aria-labelledby={'ac-filter-' + filter} aria-label="Vos discussions">
          {shown.map((c) => (
            <li key={c.id}>
              <button type="button" className="ac-row" onClick={() => openChat(c.id)}>
                <span className="ac-avatar-wrap">
                  <Avatar name={c.title} photo={c.photo} seed={c.id} />
                  {isOnline(peerSeen(c), Date.now()) && <span className="ac-online-dot on-avatar" aria-hidden="true" />}
                </span>
                <span className="ac-row-main">
                  <span className="ac-row-top">
                    <span className="ac-row-title">
                      {c.type === 'channel' && <Megaphone size={14} aria-label="Chaîne" />}
                      {c.type === 'group' && <Users size={14} aria-label="Groupe" />}
                      {c.title}
                    </span>
                    <RowPresence c={c} />
                    <span className={'ac-row-time' + (c.unread ? ' unread' : '')}>{timeShort(c.lastAt)}</span>
                  </span>
                  <span className="ac-row-bottom">
                    {typing[c.id] && !c.blocked
                      ? <span className="ac-row-sub typing" aria-live="polite">{typing[c.id]}</span>
                      : <span className="ac-row-sub">{c.blocked ? 'Compte bloqué' : c.lastPreview || (c.type === 'dm' ? 'Nouvelle discussion' : `${c.membersCount} membre${c.membersCount > 1 ? 's' : ''}`)}</span>}
                    {c.muted && <BellOff size={14} aria-label="Notifications coupées" />}
                    {c.unread > 0 && <span className="ac-badge" aria-label={`${c.unread} non lus`}>{c.unread > 99 ? '99+' : c.unread}</span>}
                  </span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
      <button type="button" className="ac-fab" aria-label="Nouvelle discussion" onClick={() => setCreating('menu')}><Plus size={24} /></button>
      {sharing && <ReferralShareSheet onClose={() => setSharing(false)} onCreateGroup={() => { setSharing(false); setCreating('group'); }} />}
      {creating === 'menu' && (
        <Sheet title="Nouvelle discussion" onClose={() => setCreating(null)} compact>
          <div className="ac-menu-list">
            <button type="button" onClick={() => setCreating('dm')}><UserPlus size={20} aria-hidden="true" /> Discussion privée</button>
            <button type="button" onClick={() => setCreating('group')}><Users size={20} aria-hidden="true" /> Nouveau groupe</button>
            <button type="button" onClick={() => setCreating('channel')}><Megaphone size={20} aria-hidden="true" /> Nouvelle chaîne</button>
            <button type="button" onClick={() => setCreating('join')}><Link2 size={20} aria-hidden="true" /> Rejoindre avec un lien</button>
          </div>
        </Sheet>
      )}
      {creating === 'dm' && <NewDm onClose={() => setCreating(null)} />}
      {(creating === 'group' || creating === 'channel') && <NewConv type={creating} onClose={() => setCreating(null)} />}
      {creating === 'join' && <JoinByLink onClose={() => setCreating(null)} />}
    </section>
  );
}

function GlobalSearch({ q }: { q: string }) {
  const { openChat, openPost, openProfile, notify } = useAc();
  const [res, setRes] = useState<any>(null);
  useEffect(() => {
    let alive = true;
    const t = setTimeout(async () => {
      try {
        const [users, convs, posts] = await Promise.all([ac('explore.users', { q }), ac('explore.convs', { q }), ac('explore.posts', { q })]);
        if (alive) setRes({ users: users.users, convs: convs.convs, posts: posts.posts.slice(0, 12) });
      } catch (e: any) { if (alive) notify(e.message, 'error'); }
    }, 350);
    return () => { alive = false; clearTimeout(t); };
  }, [q, notify]);
  if (!res) return <Loading label="Recherche…" />;
  const join = async (cid: string) => {
    try { await ac('conv.join', { cid }); openChat(cid); } catch (e: any) { notify(e.message, 'error'); }
  };
  if (!res.users.length && !res.convs.length && !res.posts.length) return <Empty icon={Search} title="Aucun résultat">Essayez un pseudonyme (sans @) ou un autre mot.</Empty>;
  return (
    <div className="ac-results">
      {res.users.length > 0 && <h3 className="ac-h3">Personnes</h3>}
      <ul className="ac-list">
        {res.users.map((u: any) => (
          <li key={u.uid}><button type="button" className="ac-row" onClick={() => openProfile(u.uid)}>
            <Avatar name={u.displayName} photo={u.photo} seed={u.uid} />
            <span className="ac-row-main"><span className="ac-row-title">{u.displayName}</span><span className="ac-row-sub">@{u.handle}{u.seller ? ' · Vendeur' : ''}</span></span>
          </button></li>
        ))}
      </ul>
      {res.convs.length > 0 && <h3 className="ac-h3">Groupes et chaînes</h3>}
      <ul className="ac-list">
        {res.convs.map((c: any) => (
          <li key={c.id}><button type="button" className="ac-row" onClick={() => join(c.id)}>
            <Avatar name={c.title} photo={c.photo} seed={c.id} />
            <span className="ac-row-main"><span className="ac-row-title">{c.type === 'channel' ? <Megaphone size={14} aria-hidden="true" /> : <Users size={14} aria-hidden="true" />} {c.title}</span><span className="ac-row-sub">{c.membersCount} membre{c.membersCount > 1 ? 's' : ''}</span></span>
          </button></li>
        ))}
      </ul>
      {res.posts.length > 0 && <h3 className="ac-h3">Publications</h3>}
      <div className="ac-grid">{res.posts.map((p: any) => <PostCard key={p.id} post={p} onOpen={() => openPost(p.id)} />)}</div>
    </div>
  );
}

function NewDm({ onClose }: { onClose: () => void }) {
  const { openChat, notify } = useAc();
  const [q, setQ] = useState('');
  const [users, setUsers] = useState<any[]>([]);
  useEffect(() => {
    if (q.trim().length < 2) { setUsers([]); return; }
    const t = setTimeout(() => ac('explore.users', { q: q.trim() }).then((r) => setUsers(r.users)).catch(() => {}), 300);
    return () => clearTimeout(t);
  }, [q]);
  const start = async (uid: string) => {
    try { const r = await ac('conv.dm', { uid }); onClose(); openChat(r.id); } catch (e: any) { notify(e.message, 'error'); }
  };
  return (
    <Sheet title="Discussion privée" onClose={onClose}>
      <label className="ac-field"><span>Pseudonyme</span>
        <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="ex. vendeur_dakar" autoCapitalize="none" spellCheck={false} />
      </label>
      <ul className="ac-list">
        {users.map((u) => (
          <li key={u.uid}><button type="button" className="ac-row" onClick={() => start(u.uid)}>
            <Avatar name={u.displayName} photo={u.photo} seed={u.uid} />
            <span className="ac-row-main"><span className="ac-row-title">{u.displayName}</span><span className="ac-row-sub">@{u.handle}</span></span>
          </button></li>
        ))}
      </ul>
      {q.trim().length >= 2 && !users.length && <p className="ac-hint">Aucun compte trouvé pour ce pseudonyme.</p>}
    </Sheet>
  );
}

function NewConv({ type, onClose }: { type: 'group' | 'channel'; onClose: () => void }) {
  const { openChat, notify } = useAc();
  const [title, setTitle] = useState('');
  const [about, setAbout] = useState('');
  const [visibility, setVisibility] = useState<'public' | 'private'>('public');
  const [approval, setApproval] = useState(false);
  const [busy, setBusy] = useState(false);
  const submit = async (e: any) => {
    e.preventDefault();
    setBusy(true);
    try { const r = await ac('conv.create', { type, title, about, visibility, approval: visibility === 'private' && approval }); onClose(); openChat(r.id); }
    catch (err: any) { notify(err.message, 'error'); }
    finally { setBusy(false); }
  };
  return (
    <Sheet title={type === 'channel' ? 'Nouvelle chaîne' : 'Nouveau groupe'} onClose={onClose}>
      <form className="ac-form" onSubmit={submit}>
        <p className="ac-hint">{type === 'channel' ? 'Dans une chaîne, seuls vous et les administrateurs publiez ; les abonnés lisent et réagissent.' : 'Dans un groupe, tous les membres peuvent écrire.'}</p>
        <label className="ac-field"><span>Nom</span><input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={80} required /></label>
        <label className="ac-field"><span>Description</span><textarea value={about} onChange={(e) => setAbout(e.target.value)} maxLength={300} rows={2} /></label>
        <div className="ac-segmented" role="radiogroup" aria-label="Visibilité">
          <button type="button" role="radio" aria-checked={visibility === 'public'} className={visibility === 'public' ? 'on' : ''} onClick={() => setVisibility('public')}><Globe size={16} aria-hidden="true" /> Public</button>
          <button type="button" role="radio" aria-checked={visibility === 'private'} className={visibility === 'private' ? 'on' : ''} onClick={() => setVisibility('private')}><Lock size={16} aria-hidden="true" /> Privé</button>
        </div>
        <p className="ac-hint">{visibility === 'public' ? 'Visible dans l’Explorer : tout le monde peut rejoindre.' : 'Invisible dans l’Explorer : on rejoint uniquement avec votre lien d’invitation.'}</p>
        {visibility === 'private' && (
          <label className="ac-check">
            <input type="checkbox" checked={approval} onChange={(e) => setApproval(e.target.checked)} />
            <span><strong>Approuver les nouveaux membres</strong><small>Le lien d’invitation envoie une demande ; vous l’acceptez ou la refusez.</small></span>
          </label>
        )}
        <button type="submit" className="ac-btn filled" disabled={busy || title.trim().length < 2}>{busy ? 'Création…' : 'Créer'}</button>
      </form>
    </Sheet>
  );
}

function JoinByLink({ onClose }: { onClose: () => void }) {
  const { openChat, notify } = useAc();
  const [link, setLink] = useState('');
  const submit = async (e: any) => {
    e.preventDefault();
    let code = link.trim();
    try { const u = new URL(code); code = u.searchParams.get('join') || code; } catch {}
    try {
      const r = await ac('conv.join', { inviteCode: code });
      onClose();
      if (r.pending) notify('Demande envoyée. Un administrateur du groupe doit l’accepter : vous serez prévenu.', 'success');
      else openChat(r.id);
    }
    catch (err: any) { notify(err.message, 'error'); }
  };
  return (
    <Sheet title="Rejoindre avec un lien" onClose={onClose}>
      <form className="ac-form" onSubmit={submit}>
        <label className="ac-field"><span>Lien ou code d’invitation</span><input value={link} onChange={(e) => setLink(e.target.value)} autoCapitalize="none" spellCheck={false} required /></label>
        <button type="submit" className="ac-btn filled">Rejoindre</button>
      </form>
    </Sheet>
  );
}

// Présence dans la liste : « en ligne » / « il y a 5 min » / « hier »… pour
// une discussion privée, « 3 en ligne » pour un groupe (autres membres).
const peerSeen = (c: any): number => (c.type === 'dm' && !c.blocked ? Number(c.peer?.lastSeenAt) || 0 : 0);
function RowPresence({ c }: { c: any }) {
  if (c.type === 'dm') {
    const at = peerSeen(c);
    if (!at) return null;
    const on = isOnline(at, Date.now());
    const label = lastSeenLabel(at, Date.now(), true);
    return <span className={'ac-row-presence' + (on ? ' on' : '')} title={lastSeenLabel(at)} aria-label={on ? 'En ligne' : lastSeenLabel(at)}>{label}</span>;
  }
  if (!(c.online > 0)) return null;
  return <span className="ac-row-presence on" aria-label={`${c.online} membre${c.online > 1 ? 's' : ''} en ligne`}><span className="ac-online-dot" aria-hidden="true" />{c.online} en ligne</span>;
}

// ── « écrit… » dans la liste ──────────────────────────────────────────────
// Écoute ac_typing/{cid} des discussions les plus récentes (signal sans
// contenu, lisible par les seuls membres), et fait expirer l'indicateur à
// l'écran 6 s après le dernier signal. Groupes : nom de qui écrit.
const TYPING_WATCH = 40;
const names = new Map<string, Promise<string>>();
function nameOf(uid: string) {
  if (!names.has(uid)) names.set(uid, ac('profile.get', { uid }).then((r: any) => r.profile?.displayName || r.profile?.handle || '').catch(() => ''));
  return names.get(uid)!;
}

function useInboxTyping(convs: any[] | null, selfUid: string): Record<string, string> {
  const ids = useMemo(() => (convs || []).filter((c) => c.type !== 'channel' && c.role)
    .sort((a, b) => (b.lastAt || 0) - (a.lastAt || 0)).slice(0, TYPING_WATCH).map((c) => c.id + (c.type === 'dm' ? ':dm' : '')).join(','), [convs]);
  const [raw, setRaw] = useState<Record<string, Record<string, number> | null>>({});
  const [who, setWho] = useState<Record<string, string>>({});
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!ids) return undefined;
    const stops = ids.split(',').map((entry) => {
      const cid = entry.replace(/:dm$/, '');
      return subscribeTypingRaw(cid, (value: Record<string, number> | null) => { setNow(Date.now()); setRaw((r) => ({ ...r, [cid]: value })); });
    });
    return () => stops.forEach((stop) => stop());
  }, [ids]);
  // Expiration : relu chaque seconde tant qu'un indicateur est affiché.
  const active = Object.entries(raw).some(([, v]) => freshTyping(v, selfUid, now).length > 0);
  useEffect(() => {
    if (!active) return undefined;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [active]);
  const isDm = useMemo(() => new Set(ids.split(',').filter((e) => e.endsWith(':dm')).map((e) => e.slice(0, -3))), [ids]);
  const current = Object.entries(raw).map(([cid, value]) => [cid, freshTyping(value, selfUid, now)] as const).filter(([, uids]) => uids.length > 0);
  // Noms des membres qui écrivent dans un groupe (lus une fois par personne).
  const missing = current.filter(([cid]) => !isDm.has(cid)).flatMap(([, uids]) => uids).filter((u) => !(u in who)).join(',');
  useEffect(() => {
    if (!missing) return;
    missing.split(',').forEach((u) => nameOf(u).then((n) => setWho((w) => (u in w ? w : { ...w, [u]: n }))));
  }, [missing]);
  return Object.fromEntries(current.map(([cid, uids]) => [cid, typingLabel(uids.map((u) => who[u] || ''), isDm.has(cid))]));
}
