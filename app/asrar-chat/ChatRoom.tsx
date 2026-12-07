'use client';
// Écran d'une discussion (privée, groupe ou chaîne). Messages relus par
// l'API à chaque signal temps réel (lib/asrarChat/live.js) ou par sondage de
// secours ; pièces jointes privées servies par liens signés temporaires,
// stabilisés entre deux relectures (keepMediaUrls) et renouvelés sur échec.
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft, MoreVertical, Send, Paperclip, Mic, X, Reply, Copy, Forward, Pencil, Trash2, Flag, Smile,
  Check, CheckCheck, FileText, Download, Megaphone, Users, Ban, BellOff, Bell, Link2, LogOut, Info, PlusSquare,
  ShieldCheck, UserMinus, Loader2, Lock, Camera, ChevronDown, Image as ImageIcon, Video, Newspaper,
} from 'lucide-react';
import { ac } from '@/lib/asrarChat/client';
import { uploadAsset } from '@/lib/asrarChat/upload';
import { subscribeConv, subscribeTyping, sendTyping } from '@/lib/asrarChat/live';
import { startVisiblePolling } from '@/lib/visiblePolling';
import { REACTIONS, fcfa } from '@/lib/asrarChat/logic';
import { dayKey, dayLabel, clockTime, groupPosition, keepMediaUrls, readStatus, formatClock } from '@/lib/asrarChat/conversation';
import { useAc } from './context';
import { Avatar, Loading, ErrorState, Sheet, Modal, presence, bytes, PostCard, useNow, dateTime } from './ui';
import ReportSheet from './ReportSheet';
import VoiceNote from './VoiceNote';

const POLL_MS = 10000;
const JUMP_MAX_PAGES = 8; // pages anciennes chargées au plus pour retrouver un message cité
const KIND_LABEL: Record<string, string> = { image: 'Photo', video: 'Vidéo', audio: 'Message vocal', document: 'Document', post: 'Publication' };
const KIND_ICON: Record<string, any> = { image: ImageIcon, video: Video, audio: Mic, document: FileText, post: Newspaper };

/** Aperçu d'un message cité : texte, sinon icône + type (+ durée d'un vocal). */
function QuotePreview({ reply }: { reply: any }) {
  if (reply.text) return <span className="ac-quote-text" dir="auto">{reply.text}</span>;
  const Icon = KIND_ICON[reply.kind];
  const label = KIND_LABEL[reply.kind] || 'Message';
  return (
    <span className="ac-quote-text kind">
      {Icon && <Icon size={15} aria-hidden="true" />}
      {label}{reply.kind === 'audio' && reply.duration ? ` · ${formatClock(reply.duration)}` : ''}
    </span>
  );
}

const mergeById = (prev: any[], incoming: any[]) => {
  const byId = new Map(prev.map((m) => [m.id, m]));
  for (const m of incoming) byId.set(m.id, m);
  return [...byId.values()].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
};

export default function ChatRoom({ cid, onClose }: { cid: string; onClose: () => void }) {
  const { me, notify, openProfile, openPost, publishIn } = useAc();
  const [conv, setConv] = useState<any>(null);
  const [error, setError] = useState('');
  const [messages, setMessages] = useState<any[]>([]);
  const [authors, setAuthors] = useState<Record<string, any>>({});
  const [meta, setMeta] = useState<any>({});
  const [hasMore, setHasMore] = useState(false);
  const [typing, setTyping] = useState<string[]>([]);
  const [menu, setMenu] = useState(false);
  const [sheet, setSheet] = useState<null | 'info' | 'members' | 'report'>(null);
  const [selected, setSelected] = useState<any>(null);
  const [infoFor, setInfoFor] = useState<any>(null);
  const [replyTo, setReplyTo] = useState<any>(null);
  const [editing, setEditing] = useState<any>(null);
  const [forwarding, setForwarding] = useState<any>(null);
  const [reporting, setReporting] = useState<any>(null);
  const [viewer, setViewer] = useState<string | null>(null);
  const [flash, setFlash] = useState('');
  const listRef = useRef<HTMLDivElement>(null);
  const lastSeenId = useRef<string>('');
  const messagesRef = useRef<any[]>([]);
  messagesRef.current = messages;
  const hasMoreRef = useRef(false);
  hasMoreRef.current = hasMore;
  const staleUrls = useRef<Set<string>>(new Set());
  const anchor = useRef<{ h: number; t: number } | null>(null);
  const now = useNow(30000);

  const loadConv = useCallback(async () => {
    try { setConv((await ac('conv.get', { cid })).conv); setError(''); }
    catch (e: any) { setError(e.message); }
  }, [cid]);

  const loadMessages = useCallback(async () => {
    const first = !messagesRef.current.length;
    try {
      const r = await ac('msg.list', { cid });
      setMessages((prev) => {
        // Conserve les pages plus anciennes déjà chargées ; garde les liens
        // signés encore valables (pas de rechargement d'image ni de vocal).
        const older = prev.filter((m) => r.messages.length && m.id < r.messages[0].id);
        return [...older, ...keepMediaUrls(prev, r.messages, Date.now(), staleUrls.current)];
      });
      setAuthors((a) => ({ ...a, ...r.authors }));
      setMeta({ peerReadAt: r.peerReadAt || 0, peerReadMid: r.peerReadMid || '', readCount: r.readCount || {} });
      if (first) setHasMore(r.hasMore);
      const last = r.messages[r.messages.length - 1];
      if (last && last.id !== lastSeenId.current) {
        const fromOthers = last.uid !== me.uid;
        lastSeenId.current = last.id;
        if (fromOthers && document.visibilityState === 'visible') ac('msg.read', { cid }).catch(() => {});
      }
    } catch (e: any) { if (first) setError(e.message); }
  }, [cid, me.uid]);

  useEffect(() => { loadConv(); }, [loadConv]);
  useEffect(() => startVisiblePolling(loadMessages, POLL_MS), [loadMessages]);
  // Signaux temps réel réservés aux membres (rules : ac_signals) ; un visiteur
  // d'une discussion publique se contente du sondage, sans refus de règles.
  useEffect(() => (conv?.role ? subscribeConv(cid, loadMessages) : undefined), [cid, loadMessages, conv?.role]);
  useEffect(() => (conv?.role ? subscribeTyping(cid, me.uid, setTyping) : undefined), [cid, me.uid, conv?.role]);

  // Nouveau message : on descend si l'on était déjà en bas (ou si c'est le
  // mien), sans arracher la lecture d'anciens messages.
  const lastMsg = messages[messages.length - 1];
  const nearBottom = useRef(true);
  useEffect(() => {
    const el = listRef.current;
    if (el && (nearBottom.current || lastMsg?.uid === me.uid)) el.scrollTop = el.scrollHeight;
  }, [lastMsg?.id, lastMsg?.uid, me.uid]);
  // Pages anciennes ajoutées en tête : la vue reste sur le même message.
  const firstId = messages[0]?.id;
  useLayoutEffect(() => {
    const el = listRef.current;
    if (el && anchor.current) { el.scrollTop = el.scrollHeight - anchor.current.h + anchor.current.t; anchor.current = null; }
  }, [firstId]);

  const fetchOlder = async () => {
    const list = messagesRef.current;
    if (!list.length) return false;
    const r = await ac('msg.list', { cid, before: list[0].id });
    const el = listRef.current;
    if (el) anchor.current = { h: el.scrollHeight, t: el.scrollTop };
    setMessages((prev) => mergeById(prev, r.messages));
    setAuthors((a) => ({ ...a, ...r.authors }));
    setHasMore(r.hasMore);
    hasMoreRef.current = r.hasMore;
    messagesRef.current = mergeById(messagesRef.current, r.messages);
    return r.messages.length > 0;
  };
  const loadOlder = async () => { try { await fetchOlder(); } catch (e: any) { notify(e.message, 'error'); } };

  // Lien signé refusé (expiré, coupé) : on le marque et on relit la page qui
  // contient le message pour obtenir un lien neuf.
  const refreshMedia = useCallback(async (url: string) => {
    staleUrls.current.add(url);
    const list = messagesRef.current;
    const i = list.findIndex((m) => m.media?.url === url);
    const latestStart = list.length > 0 ? list.length - Math.min(list.length, 50) : 0;
    if (i < 0 || i >= latestStart) { await loadMessages(); return; }
    try {
      const r = await ac('msg.list', { cid, before: list[i + 1].id });
      setMessages((prev) => mergeById(prev, r.messages));
      setAuthors((a) => ({ ...a, ...r.authors }));
    } catch {}
  }, [cid, loadMessages]);

  // Retour au message cité : défilement et surbrillance, en chargeant au
  // besoin quelques pages plus anciennes.
  const jumpTo = async (mid: string) => {
    const show = () => {
      const el = document.getElementById('ac-m-' + mid);
      if (!el) return false;
      el.scrollIntoView({ block: 'center', behavior: 'smooth' });
      setFlash(mid);
      setTimeout(() => setFlash((f) => (f === mid ? '' : f)), 1600);
      return true;
    };
    if (show()) return;
    try {
      for (let n = 0; n < JUMP_MAX_PAGES && hasMoreRef.current; n++) {
        if (messagesRef.current.length && mid >= messagesRef.current[0].id) break;
        if (!(await fetchOlder())) break;
        await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      }
      await new Promise((r) => setTimeout(r, 30));
      if (!show()) notify('Message d’origine introuvable (supprimé ou trop ancien).', 'error');
    } catch (e: any) { notify(e.message, 'error'); }
  };

  const join = async () => {
    try { await ac('conv.join', { cid }); await loadConv(); notify('Vous avez rejoint la discussion.', 'success'); }
    catch (e: any) { notify(e.message, 'error'); }
  };

  const act = async (action: string, body: any, okMsg?: string) => {
    try { await ac(action, { cid, ...body }); if (okMsg) notify(okMsg, 'success'); await loadMessages(); }
    catch (e: any) { notify(e.message, 'error'); }
  };

  const subtitle = useMemo(() => {
    if (!conv) return '';
    if (typing.length) {
      const names = typing.map((uid) => authors[uid]?.displayName || 'Quelqu’un');
      return names.length === 1 ? `${names[0]} écrit…` : `${names.length} personnes écrivent…`;
    }
    if (conv.type === 'dm') return conv.blockedMe ? '' : presence(conv.peer?.lastSeenAt || 0);
    return `${conv.membersCount} ${conv.type === 'channel' ? 'abonné' : 'membre'}${conv.membersCount > 1 ? 's' : ''}`;
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `now` rafraîchit la présence
  }, [conv, typing, authors, now]);

  const copyInvite = async () => {
    const url = `${window.location.origin}/asrar-chat?join=${encodeURIComponent(conv.inviteCode)}`;
    try { await navigator.clipboard.writeText(url); notify('Lien d’invitation copié.', 'success'); }
    catch { window.prompt('Copiez le lien d’invitation :', url); }
  };

  const leave = async () => {
    if (!window.confirm(conv.type === 'dm' ? 'Masquer cette discussion ?' : `Quitter « ${conv.title} » ?`)) return;
    try { await ac('conv.leave', { cid }); onClose(); } catch (e: any) { notify(e.message, 'error'); }
  };

  const toggleBlock = async () => {
    const blocked = !conv.blocked;
    if (blocked && !window.confirm(`Bloquer ${conv.title} ? Il ne pourra plus vous écrire.`)) return;
    try { await ac('block.set', { uid: conv.peer.uid, blocked }); await loadConv(); notify(blocked ? 'Compte bloqué.' : 'Compte débloqué.', 'success'); }
    catch (e: any) { notify(e.message, 'error'); }
  };

  const toggleMute = async () => {
    try { await ac('conv.mute', { cid, muted: !conv.muted }); await loadConv(); } catch (e: any) { notify(e.message, 'error'); }
  };

  const nameOf = (uid: string) => (uid === me.uid ? 'Vous' : authors[uid]?.displayName || 'Membre');

  return (
    <div className="ac-room" role="dialog" aria-modal="true" aria-label={conv?.title || 'Discussion'}>
      <header className="ac-room-head">
        <button type="button" className="ac-icon-btn" aria-label="Retour aux discussions" onClick={onClose}><ArrowLeft size={22} /></button>
        {conv && (
          <button type="button" className="ac-room-id" onClick={() => (conv.type === 'dm' ? conv.peer && openProfile(conv.peer.uid) : setSheet('info'))}>
            <Avatar name={conv.title} photo={conv.photo} seed={conv.type === 'dm' ? conv.peer?.uid : cid} size={38} />
            <span className="ac-room-titles">
              <span className="ac-room-title">{conv.type === 'channel' && <Megaphone size={14} aria-hidden="true" />}{conv.title}</span>
              <span className={'ac-room-sub' + (typing.length ? ' typing' : '')}>{subtitle}</span>
            </span>
          </button>
        )}
        {conv && <button type="button" className="ac-icon-btn" aria-label="Options de la discussion" aria-expanded={menu} onClick={() => setMenu((v) => !v)}><MoreVertical size={22} /></button>}
        {menu && conv && (
          <div className="ac-popover" role="menu" onClick={() => setMenu(false)}>
            {conv.type !== 'dm' && <button role="menuitem" type="button" onClick={() => setSheet('info')}><Info size={18} /> Infos</button>}
            {conv.type !== 'dm' && (conv.type === 'group' || conv.canModerate) && conv.role && <button role="menuitem" type="button" onClick={() => setSheet('members')}><Users size={18} /> Membres</button>}
            {conv.canPost && <button role="menuitem" type="button" onClick={() => publishIn(cid)}><PlusSquare size={18} /> Publier un contenu</button>}
            {conv.canModerate && conv.inviteCode && <button role="menuitem" type="button" onClick={copyInvite}><Link2 size={18} /> Copier le lien d’invitation</button>}
            {conv.role && <button role="menuitem" type="button" onClick={toggleMute}>{conv.muted ? <Bell size={18} /> : <BellOff size={18} />} {conv.muted ? 'Activer les notifications' : 'Couper les notifications'}</button>}
            {conv.type === 'dm' && conv.peer && <button role="menuitem" type="button" onClick={toggleBlock}><Ban size={18} /> {conv.blocked ? 'Débloquer' : 'Bloquer'}</button>}
            <button role="menuitem" type="button" onClick={() => setReporting(conv.type === 'dm' ? { target: 'user', uid: conv.peer?.uid } : { target: 'conv', cid })}><Flag size={18} /> Signaler</button>
            {conv.role && <button role="menuitem" type="button" className="danger" onClick={leave}><LogOut size={18} /> {conv.type === 'dm' ? 'Masquer' : 'Quitter'}</button>}
          </div>
        )}
      </header>

      <div className="ac-room-list" ref={listRef}
        onScroll={(e) => { const el = e.currentTarget; nearBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 160; }}>
        {error && !conv ? <ErrorState error={error} onRetry={() => { loadConv(); loadMessages(); }} /> : !conv ? <Loading /> : (
          <>
            {hasMore && <button type="button" className="ac-btn text small ac-older" onClick={loadOlder}>Messages précédents</button>}
            {messages.length === 0 && <p className="ac-room-empty">{conv.type === 'channel' ? 'Aucune publication pour l’instant.' : 'Aucun message. Dites bonjour !'}</p>}
            {messages.map((m, i) => {
              const prev = messages[i - 1];
              const newDay = !prev || dayKey(prev.at) !== dayKey(m.at);
              const mine = m.uid === me.uid;
              const pos = groupPosition(messages, i);
              return [
                newDay ? <div className="ac-day" key={'d' + m.id} role="separator"><span>{dayLabel(m.at, now)}</span></div> : null,
                <Bubble key={m.id} m={m} mine={mine} author={authors[m.uid]} first={pos.first} last={pos.last} flash={flash === m.id}
                  showAuthor={conv.type === 'group' && !mine && pos.first}
                  quoteName={m.reply && !m.reply.deleted ? nameOf(m.reply.uid) : ''}
                  status={mine ? readStatus({ m, convType: conv.type, meta, membersCount: conv.membersCount }) : null}
                  readCount={meta.readCount?.[m.id] || 0}
                  onMenu={() => setSelected(m)} onOpenPost={openPost} onView={setViewer} onAuthor={() => openProfile(m.uid)}
                  onJump={jumpTo} onStale={refreshMedia} />,
              ];
            })}
          </>
        )}
      </div>

      {conv && !conv.role && conv.visibility === 'public' && (
        <div className="ac-join-bar"><button type="button" className="ac-btn filled" onClick={join}>Rejoindre {conv.type === 'channel' ? 'la chaîne' : 'le groupe'}</button></div>
      )}
      {conv && conv.role && !conv.canPost && <div className="ac-join-bar muted">Seuls les administrateurs publient dans cette chaîne.</div>}
      {conv && conv.role && conv.canPost && (conv.blocked || conv.blockedMe) && <div className="ac-join-bar muted">{conv.blocked ? 'Vous avez bloqué ce compte.' : 'Vous ne pouvez pas répondre à ce compte.'}</div>}
      {conv && conv.role && conv.canPost && !conv.blocked && !conv.blockedMe && (
        <Composer cid={cid} replyTo={replyTo} editing={editing} quoteName={replyTo ? nameOf(replyTo.uid) : ''}
          onCancelReply={() => setReplyTo(null)} onCancelEdit={() => setEditing(null)}
          onSent={async () => { setReplyTo(null); setEditing(null); nearBottom.current = true; await loadMessages(); }} />
      )}

      {selected && (
        <MessageActions m={selected} mine={selected.uid === me.uid} canModerate={!!conv?.canModerate} canPost={!!conv?.canPost} myUid={me.uid}
          onClose={() => setSelected(null)}
          onReply={() => { setReplyTo(selected); setSelected(null); }}
          onReact={(emoji: string | null) => { act('msg.react', { mid: selected.id, emoji }); setSelected(null); }}
          onEdit={() => { setEditing(selected); setSelected(null); }}
          onInfo={() => { setInfoFor(selected); setSelected(null); }}
          onDelete={() => { if (window.confirm('Supprimer ce message pour tout le monde ?')) act('msg.delete', { mid: selected.id }, 'Message supprimé.'); setSelected(null); }}
          onForward={() => { setForwarding(selected); setSelected(null); }}
          onReport={() => { setReporting({ target: 'message', cid, mid: selected.id }); setSelected(null); }}
          onCopy={async () => { try { await navigator.clipboard.writeText(selected.text || ''); notify('Texte copié.', 'success'); } catch {} setSelected(null); }} />
      )}
      {infoFor && conv && <MessageInfoSheet cid={cid} m={infoFor} convType={conv.type} status={readStatus({ m: infoFor, convType: conv.type, meta, membersCount: conv.membersCount })} onClose={() => setInfoFor(null)} />}
      {forwarding && <ForwardSheet cid={cid} m={forwarding} onClose={() => setForwarding(null)} />}
      {reporting && <ReportSheet target={reporting} onClose={() => setReporting(null)} />}
      {sheet === 'info' && conv && <InfoSheet conv={conv} onClose={() => setSheet(null)} onSaved={loadConv} onCopyInvite={copyInvite} />}
      {sheet === 'members' && conv && <MembersSheet conv={conv} onClose={() => setSheet(null)} onChanged={loadConv} />}
      {viewer && (
        <Modal className="ac-viewer" label="Image" onClose={() => setViewer(null)}>
          <button type="button" className="ac-icon-btn ac-viewer-close" aria-label="Fermer" onClick={() => setViewer(null)}><X size={22} /></button>
          {/* eslint-disable-next-line @next/next/no-img-element -- lien signé temporaire */}
          <img src={viewer} alt="" onContextMenu={(e) => e.preventDefault()} />
        </Modal>
      )}
    </div>
  );
}

function Media({ m, mine, onView, onStale }: { m: any; mine: boolean; onView: (url: string) => void; onStale: (url: string) => void }) {
  const media = m.media;
  if (!media) return null;
  if (media.kind === 'image') {
    return (
      <button type="button" className="ac-media-img" onClick={() => onView(media.url)} aria-label="Agrandir l’image">
        {/* eslint-disable-next-line @next/next/no-img-element -- lien signé temporaire */}
        <img src={media.url} alt="" loading="lazy" style={media.w && media.h ? { aspectRatio: `${media.w} / ${media.h}` } : undefined}
          onError={() => onStale(media.url)} onContextMenu={(e) => e.preventDefault()} />
      </button>
    );
  }
  if (media.kind === 'video') return <video className="ac-media-video" src={media.url} controls preload="metadata" playsInline controlsList="nodownload" onError={() => onStale(media.url)} onContextMenu={(e) => e.preventDefault()} />;
  if (media.kind === 'audio') return <VoiceNote id={m.id} media={media} mine={mine} onStale={onStale} />;
  return (
    <a className="ac-media-doc" href={media.url} target="_blank" rel="noopener noreferrer">
      <FileText size={26} aria-hidden="true" />
      <span><strong dir="auto">{media.name || 'Document'}</strong><small>{[media.fmt?.toUpperCase(), bytes(media.bytes)].filter(Boolean).join(' · ')}</small></span>
      <Download size={18} aria-hidden="true" />
    </a>
  );
}

// Appui long (≈ 450 ms sans bouger) : ouvre les actions du message, comme
// sur WhatsApp ; un défilement annule. Le clic qui suit est neutralisé.
const LONG_PRESS_MS = 450;
function useLongPress(onFire: () => void) {
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const start = useRef<{ x: number; y: number } | null>(null);
  const fired = useRef(false);
  const clear = () => { if (timer.current) clearTimeout(timer.current); timer.current = null; start.current = null; };
  useEffect(() => clear, []);
  return {
    onPointerDown: (e: React.PointerEvent) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      fired.current = false;
      start.current = { x: e.clientX, y: e.clientY };
      timer.current = setTimeout(() => { fired.current = true; clear(); navigator.vibrate?.(12); onFire(); }, LONG_PRESS_MS);
    },
    onPointerMove: (e: React.PointerEvent) => {
      if (start.current && Math.hypot(e.clientX - start.current.x, e.clientY - start.current.y) > 10) clear();
    },
    onPointerUp: clear,
    onPointerCancel: clear,
    onPointerLeave: clear,
    onClickCapture: (e: React.MouseEvent) => { if (fired.current) { e.preventDefault(); e.stopPropagation(); fired.current = false; } },
    onContextMenu: (e: React.MouseEvent) => { e.preventDefault(); if (!fired.current) onFire(); },
  };
}

function Ticks({ status, readCount }: { status: string | null; readCount: number }) {
  if (status === 'read') return <CheckCheck size={17} className="ac-tick read" aria-label="Lu" />;
  if (status === 'partial') return <CheckCheck size={17} className="ac-tick partial" aria-label={`Lu par ${readCount}`} />;
  if (status === 'sent') return <Check size={17} className="ac-tick" aria-label="Envoyé" />;
  return null;
}

function Bubble({ m, mine, author, first, last, flash, showAuthor, quoteName, status, readCount, onMenu, onOpenPost, onView, onAuthor, onJump, onStale }: any) {
  const press = useLongPress(onMenu);
  const reactions = Object.values(m.reactions || {}).filter(Boolean) as string[];
  const counts = reactions.reduce((acc: Record<string, number>, r) => ({ ...acc, [r]: (acc[r] || 0) + 1 }), {});
  const cls = 'ac-msg' + (mine ? ' mine' : '') + (first ? ' first' : '') + (last ? ' last' : '') + (flash ? ' flash' : '');
  if (m.deleted) {
    return <div id={'ac-m-' + m.id} className={cls}><div className="ac-bubble deleted"><Trash2 size={17} aria-hidden="true" /> Message supprimé</div></div>;
  }
  const media = m.media;
  const visual = media && (media.kind === 'image' || media.kind === 'video');
  // Heure posée sur l'image quand il n'y a pas de texte (comme WhatsApp).
  const overlay = visual && !m.text && !m.post;
  const meta = (
    <span className={'ac-meta' + (overlay ? ' on-media' : '')}>
      {m.editedAt ? <span className="ac-edited">modifié</span> : null}
      <time dateTime={new Date(m.at).toISOString()}>{clockTime(m.at)}</time>
      <Ticks status={status} readCount={readCount} />
    </span>
  );
  return (
    <div id={'ac-m-' + m.id} className={cls + (m.post ? ' has-post' : '') + (visual ? ' has-media' : '') + (media?.kind === 'audio' ? ' has-voice' : '')}>
      {showAuthor && <button type="button" className="ac-msg-author" onClick={onAuthor} dir="auto">{author?.displayName || 'Membre'}</button>}
      <div className="ac-bubble" {...press}>
        {m.forwarded && <span className="ac-fwd"><Forward size={12} aria-hidden="true" /> Transféré</span>}
        {m.reply && (
          m.reply.deleted
            ? <span className="ac-quote deleted">Message supprimé</span>
            : (
              <button type="button" className="ac-quote" onClick={() => onJump(m.reply.id)} aria-label={`Voir le message cité de ${quoteName}`}>
                <strong dir="auto">{quoteName}</strong>
                <QuotePreview reply={m.reply} />
              </button>
            )
        )}
        <Media m={m} mine={mine} onView={onView} onStale={onStale} />
        {m.post && (
          <div className="ac-msg-post">
            <PostCard post={m.post} compact onOpen={() => onOpenPost(m.post.id)} />
            {m.post.price > 0 && !m.post.unlocked && !m.post.unavailable && (
              <button type="button" className="ac-btn filled small ac-unlock" onClick={() => onOpenPost(m.post.id)}><Lock size={14} aria-hidden="true" /> Déverrouiller pour {fcfa(m.post.price)}</button>
            )}
          </div>
        )}
        {m.text && <p className="ac-text" dir="auto">{m.text}</p>}
        {meta}
        <button type="button" className="ac-msg-chev" aria-label="Actions sur le message" onClick={onMenu}><ChevronDown size={16} /></button>
      </div>
      {reactions.length > 0 && (
        <button type="button" className="ac-reactions" aria-label="Réactions" onClick={onMenu}>
          {Object.entries(counts).map(([emoji, n]) => <span key={emoji} className="ac-reaction">{emoji}{n > 1 ? ' ' + n : ''}</span>)}
        </button>
      )}
    </div>
  );
}

function MessageActions({ m, mine, myUid, canModerate, canPost, onClose, onReply, onReact, onEdit, onInfo, onDelete, onForward, onReport, onCopy }: any) {
  const myReaction = m.reactions?.[myUid];
  return (
    <Sheet title="Message" onClose={onClose} compact>
      <div className="ac-reaction-picker" role="group" aria-label="Réagir">
        {REACTIONS.map((r) => <button key={r} type="button" className={myReaction === r ? 'on' : ''} onClick={() => onReact(myReaction === r ? null : r)} aria-label={`Réagir ${r}`} aria-pressed={myReaction === r}>{r}</button>)}
        {myReaction && <button type="button" onClick={() => onReact(null)} aria-label="Retirer ma réaction"><Smile size={18} /></button>}
      </div>
      <div className="ac-menu-list">
        {canPost && <button type="button" onClick={onReply}><Reply size={18} aria-hidden="true" /> Répondre</button>}
        {m.text && <button type="button" onClick={onCopy}><Copy size={18} aria-hidden="true" /> Copier le texte</button>}
        <button type="button" onClick={onForward}><Forward size={18} aria-hidden="true" /> Transférer</button>
        {mine && <button type="button" onClick={onInfo}><Info size={18} aria-hidden="true" /> Infos du message</button>}
        {mine && !m.post && !!m.text && <button type="button" onClick={onEdit}><Pencil size={18} aria-hidden="true" /> Modifier</button>}
        {(mine || canModerate) && <button type="button" className="danger" onClick={onDelete}><Trash2 size={18} aria-hidden="true" /> Supprimer pour tous</button>}
        {!mine && <button type="button" onClick={onReport}><Flag size={18} aria-hidden="true" /> Signaler</button>}
      </div>
    </Sheet>
  );
}

// « Infos du message » : qui a lu, qui n'a pas encore lu. L'heure exacte de
// chaque lecture n'est pas enregistrée (seul le dernier message lu l'est).
function MessageInfoSheet({ cid, m, convType, status, onClose }: any) {
  const { notify } = useAc();
  const [info, setInfo] = useState<any>(null);
  useEffect(() => {
    ac('msg.info', { cid, mid: m.id }).then(setInfo).catch((e) => { notify(e.message, 'error'); onClose(); });
  }, [cid, m.id, notify, onClose]);
  const people = (list: any[]) => (
    <ul className="ac-list">
      {list.map((u) => (
        <li key={u.uid}><div className="ac-row static">
          <Avatar name={u.displayName} photo={u.photo} seed={u.uid} size={34} />
          <span className="ac-row-main"><span className="ac-row-title" dir="auto">{u.displayName}</span><span className="ac-row-sub">@{u.handle}</span></span>
        </div></li>
      ))}
    </ul>
  );
  return (
    <Sheet title="Infos du message" onClose={onClose}>
      <div className="ac-msginfo-preview">
        <p dir="auto">{m.text || KIND_LABEL[m.media?.kind] || (m.post ? 'Publication' : 'Message')}</p>
      </div>
      {!info ? <Loading /> : (
        <div className="ac-msginfo">
          <p className="ac-msginfo-line"><Check size={16} aria-hidden="true" /> Envoyé · {dateTime(info.at)}</p>
          {info.editedAt && <p className="ac-msginfo-line"><Pencil size={15} aria-hidden="true" /> Modifié · {dateTime(info.editedAt)}</p>}
          {convType === 'dm' && (
            <p className={'ac-msginfo-line' + (status === 'read' ? ' read' : '')}>
              <CheckCheck size={16} aria-hidden="true" /> {status === 'read' ? 'Lu' : 'Pas encore lu'}
            </p>
          )}
          {convType === 'channel' && <p className="ac-msginfo-line"><CheckCheck size={16} aria-hidden="true" /> Vu par {info.readCount} abonné{info.readCount > 1 ? 's' : ''} sur {info.total}</p>}
          {convType === 'group' && (
            <>
              <h3 className="ac-msginfo-h read"><CheckCheck size={16} aria-hidden="true" /> Lu par {info.readCount}</h3>
              {info.read?.length ? people(info.read) : <p className="ac-hint">Personne pour l’instant.</p>}
              <h3 className="ac-msginfo-h"><Check size={16} aria-hidden="true" /> Pas encore lu · {info.total - info.readCount}</h3>
              {info.pending?.length ? people(info.pending) : <p className="ac-hint">Tout le monde l’a lu.</p>}
            </>
          )}
          <p className="ac-hint">L’heure exacte de chaque lecture n’est pas enregistrée.</p>
        </div>
      )}
    </Sheet>
  );
}

const REC_MAX_S = 15 * 60;

function Composer({ cid, replyTo, editing, quoteName, onCancelReply, onCancelEdit, onSent }: any) {
  const { me, notify } = useAc();
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<number | null>(null);
  const [recording, setRecording] = useState<{ recorder: MediaRecorder; started: number } | null>(null);
  const [elapsed, setElapsed] = useState(0);
  const cancelled = useRef(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const areaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => { if (editing) { setText(editing.text || ''); areaRef.current?.focus(); } }, [editing]);
  useEffect(() => { if (replyTo) areaRef.current?.focus(); }, [replyTo]);
  // Chronomètre de l'enregistrement ; arrêt automatique à REC_MAX_S.
  useEffect(() => {
    if (!recording) return undefined;
    const t = setInterval(() => {
      const s = (Date.now() - recording.started) / 1000;
      setElapsed(s);
      if (s >= REC_MAX_S && recording.recorder.state === 'recording') recording.recorder.stop();
    }, 250);
    return () => clearInterval(t);
  }, [recording]);
  // Quitter la discussion pendant un enregistrement : rien n'est envoyé.
  const recRef = useRef<MediaRecorder | null>(null);
  recRef.current = recording?.recorder || null;
  useEffect(() => () => { if (recRef.current?.state === 'recording') { cancelled.current = true; recRef.current.stop(); } }, []);
  // Champ qui grandit avec le texte (jusqu'au max-height CSS).
  useEffect(() => {
    const el = areaRef.current;
    if (el) { el.style.height = 'auto'; el.style.height = el.scrollHeight + 'px'; }
  }, [text]);

  const send = async (extra: any = {}) => {
    const value = text.trim();
    if (!value && !extra.asset) return;
    setBusy(true);
    try {
      if (editing) await ac('msg.edit', { cid, mid: editing.id, text: value });
      else await ac('msg.send', { cid, text: value, replyTo: replyTo?.id, ...extra });
      setText('');
      await onSent();
    } catch (e: any) { notify(e.message, 'error'); }
    finally { setBusy(false); }
  };

  const attach = async (file: File | undefined) => {
    if (!file) return;
    setProgress(0);
    try {
      const asset = await uploadAsset(file, { visibility: 'private', onProgress: setProgress });
      await send({ asset });
    } catch (e: any) { notify(e.message, 'error'); }
    finally { setProgress(null); if (fileRef.current) fileRef.current.value = ''; }
  };

  const startRecording = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const type = ['audio/webm;codecs=opus', 'audio/ogg;codecs=opus', 'audio/mp4'].find((t) => (window as any).MediaRecorder?.isTypeSupported?.(t)) || '';
      const recorder = new MediaRecorder(stream, type ? { mimeType: type } : undefined);
      const chunks: Blob[] = [];
      const started = Date.now();
      const replyId = replyTo?.id;
      cancelled.current = false;
      recorder.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        setRecording(null); setElapsed(0);
        if (cancelled.current) return;
        const secs = Math.round((Date.now() - started) / 1000);
        if (secs < 1) { notify('Vocal trop court : maintenez l’enregistrement au moins une seconde.', 'error'); return; }
        const mime = recorder.mimeType || 'audio/webm';
        const ext = mime.includes('ogg') ? 'ogg' : mime.includes('mp4') ? 'm4a' : 'webm';
        const file = new File(chunks, `vocal.${ext}`, { type: mime.split(';')[0] });
        setProgress(0);
        try {
          const asset = await uploadAsset(file, { visibility: 'private', rt: 'video', duration: secs, onProgress: setProgress });
          await ac('msg.send', { cid, replyTo: replyId, asset: { ...asset, audio: true } });
          await onSent();
        } catch (e: any) { notify(e.message, 'error'); }
        finally { setProgress(null); }
      };
      recorder.start(1000);
      setElapsed(0);
      setRecording({ recorder, started });
    } catch {
      notify('Micro indisponible : autorisez l’accès au microphone.', 'error');
    }
  };
  const stopRecording = (cancel: boolean) => {
    cancelled.current = cancel;
    if (recording?.recorder.state === 'recording') recording.recorder.stop();
  };

  return (
    <div className="ac-composer-wrap">
      {(replyTo || editing) && (
        <div className="ac-composer-ctx">
          {editing ? <Pencil size={16} aria-hidden="true" /> : <Reply size={16} aria-hidden="true" />}
          <span><strong dir="auto">{editing ? 'Modifier le message' : `Réponse à ${quoteName}`}</strong>{replyTo && <small dir="auto">{replyTo.text || KIND_LABEL[replyTo.media?.kind] || 'Pièce jointe'}</small>}</span>
          <button type="button" className="ac-icon-btn" aria-label="Annuler" onClick={() => { if (editing) { setText(''); onCancelEdit(); } else onCancelReply(); }}><X size={18} /></button>
        </div>
      )}
      {progress !== null && <div className="ac-progress" role="progressbar" aria-valuenow={progress} aria-valuemin={0} aria-valuemax={100} aria-label="Envoi du fichier"><span style={{ width: progress + '%' }} /></div>}
      <form className="ac-composer" onSubmit={(e) => { e.preventDefault(); send(); }}>
        {recording ? (
          <>
            <button type="button" className="ac-icon-btn ac-rec-cancel" aria-label="Annuler le vocal" onClick={() => stopRecording(true)}><Trash2 size={21} /></button>
            <span className="ac-recording" role="timer" aria-live="off">
              <span className="ac-rec-dot" aria-hidden="true" />
              <span className="ac-rec-time">{formatClock(elapsed)}</span>
              <span className="ac-rec-hint">Enregistrement…</span>
            </span>
            <button type="button" className="ac-send" aria-label="Envoyer le vocal" onClick={() => stopRecording(false)}><Send size={20} /></button>
          </>
        ) : (
          <>
            {!editing && (
              <>
                <input ref={fileRef} type="file" hidden accept="image/*,video/*,audio/*,.pdf,.epub,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt,.zip" onChange={(e) => attach(e.target.files?.[0])} />
                <button type="button" className="ac-icon-btn" aria-label="Joindre un fichier" disabled={busy || progress !== null} onClick={() => fileRef.current?.click()}><Paperclip size={21} /></button>
              </>
            )}
            <textarea ref={areaRef} value={text} rows={1} placeholder="Message" aria-label="Message" maxLength={4000} dir="auto"
              onChange={(e) => { setText(e.target.value); if (e.target.value) sendTyping(cid, me.uid); }}
              onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && window.matchMedia('(pointer: fine)').matches) { e.preventDefault(); send(); } }} />
            {text.trim() || editing ? (
              <button type="submit" className="ac-send" aria-label={editing ? 'Enregistrer' : 'Envoyer'} disabled={busy}>{busy ? <Loader2 size={20} className="ac-spin" /> : editing ? <Check size={20} /> : <Send size={20} />}</button>
            ) : (
              <button type="button" className="ac-send" aria-label="Enregistrer un message vocal" disabled={busy || progress !== null} onClick={startRecording}><Mic size={20} /></button>
            )}
          </>
        )}
      </form>
    </div>
  );
}

function ForwardSheet({ cid, m, onClose }: { cid: string; m: any; onClose: () => void }) {
  const { notify } = useAc();
  const [convs, setConvs] = useState<any[] | null>(null);
  useEffect(() => { ac('conv.list').then((r) => setConvs(r.convs.filter((c: any) => c.id !== cid && (c.type !== 'channel' || ['owner', 'admin'].includes(c.role))))).catch((e) => notify(e.message, 'error')); }, [cid, notify]);
  const forward = async (to: string) => {
    try { await ac('msg.forward', { cid, mid: m.id, to }); notify('Message transféré.', 'success'); onClose(); }
    catch (e: any) { notify(e.message, 'error'); }
  };
  return (
    <Sheet title="Transférer vers…" onClose={onClose} compact>
      {!convs ? <Loading /> : convs.length === 0 ? <p className="ac-hint">Aucune autre discussion.</p> : (
        <ul className="ac-list">
          {convs.map((c) => (
            <li key={c.id}><button type="button" className="ac-row" onClick={() => forward(c.id)}>
              <Avatar name={c.title} photo={c.photo} seed={c.id} size={38} />
              <span className="ac-row-main"><span className="ac-row-title">{c.title}</span></span>
            </button></li>
          ))}
        </ul>
      )}
    </Sheet>
  );
}

function InfoSheet({ conv, onClose, onSaved, onCopyInvite }: any) {
  const { notify } = useAc();
  const [title, setTitle] = useState(conv.title);
  const [about, setAbout] = useState(conv.about);
  const [visibility, setVisibility] = useState(conv.visibility);
  const [photo, setPhoto] = useState(conv.photo || '');
  const [uploading, setUploading] = useState(false);
  const photoRef = useRef<HTMLInputElement>(null);
  const isOwner = conv.role === 'owner';
  const save = async (extra: any = {}) => {
    try { await ac('conv.update', { cid: conv.id, title, about, visibility, ...extra }); notify('Enregistré.', 'success'); await onSaved(); onClose(); }
    catch (e: any) { notify(e.message, 'error'); }
  };
  // Photo enregistrée dès le choix (propriétaire uniquement, contrôlé aussi côté serveur).
  // Nom, description et visibilité enregistrés gardent leur valeur actuelle.
  const pickPhoto = async (file?: File) => {
    if (!file) return;
    setUploading(true);
    try {
      const asset = await uploadAsset(file, { visibility: 'public', rt: 'image' });
      await ac('conv.update', { cid: conv.id, title: conv.title, about: conv.about, visibility: conv.visibility, photo: asset });
      setPhoto(URL.createObjectURL(file));
      notify('Photo du groupe mise à jour.', 'success');
      await onSaved();
    } catch (e: any) { notify(e.message, 'error'); }
    finally { setUploading(false); if (photoRef.current) photoRef.current.value = ''; }
  };
  return (
    <Sheet title={conv.type === 'channel' ? 'Chaîne' : 'Groupe'} onClose={onClose}>
      <div className="ac-info-head">
        <Avatar name={conv.title} photo={photo} seed={conv.id} size={72} />
        {isOwner && <>
          <input ref={photoRef} type="file" accept="image/*" hidden onChange={(e) => pickPhoto(e.target.files?.[0])} />
          <button type="button" className="ac-btn tonal small" onClick={() => photoRef.current?.click()} disabled={uploading}>
            {uploading ? <Loader2 size={15} className="ac-spin" aria-hidden="true" /> : <Camera size={15} aria-hidden="true" />} {uploading ? 'Envoi…' : photo ? 'Changer la photo' : 'Ajouter une photo'}
          </button>
        </>}
        <strong>{conv.title}</strong>
        <span className="ac-hint">{conv.visibility === 'public' ? 'Public' : 'Privé'} · {conv.membersCount} membre{conv.membersCount > 1 ? 's' : ''}</span>
        {conv.owner && <span className="ac-hint">Créé par {conv.owner.displayName}</span>}
      </div>
      {conv.about && !conv.canModerate && <p className="ac-about">{conv.about}</p>}
      {conv.canModerate && (
        <form className="ac-form" onSubmit={(e) => { e.preventDefault(); save(); }}>
          <label className="ac-field"><span>Nom</span><input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={80} /></label>
          <label className="ac-field"><span>Description</span><textarea value={about} onChange={(e) => setAbout(e.target.value)} maxLength={300} rows={2} /></label>
          <label className="ac-field"><span>Visibilité</span>
            <select value={visibility} onChange={(e) => setVisibility(e.target.value)}><option value="public">Public (visible dans l’Explorer)</option><option value="private">Privé (sur invitation)</option></select>
          </label>
          <button type="submit" className="ac-btn filled">Enregistrer</button>
          <div className="ac-row-actions">
            <button type="button" className="ac-btn tonal" onClick={onCopyInvite}><Link2 size={16} aria-hidden="true" /> Copier le lien</button>
            <button type="button" className="ac-btn text" onClick={() => { if (window.confirm('Créer un nouveau lien ? L’ancien ne fonctionnera plus.')) save({ resetInvite: true }); }}>Nouveau lien</button>
          </div>
        </form>
      )}
    </Sheet>
  );
}

function MembersSheet({ conv, onClose, onChanged }: any) {
  const { me, notify, openProfile } = useAc();
  const [members, setMembers] = useState<any[] | null>(null);
  const load = useCallback(async () => {
    try { setMembers((await ac('conv.members', { cid: conv.id })).members); } catch (e: any) { notify(e.message, 'error'); onClose(); }
  }, [conv.id, notify, onClose]);
  useEffect(() => { load(); }, [load]);
  const run = async (action: string, body: any, msg: string) => {
    try { await ac(action, { cid: conv.id, ...body }); notify(msg, 'success'); await load(); await onChanged(); } catch (e: any) { notify(e.message, 'error'); }
  };
  const ROLE: Record<string, string> = { owner: 'Propriétaire', admin: 'Administrateur', member: '' };
  return (
    <Sheet title="Membres" onClose={onClose}>
      {!members ? <Loading /> : (
        <ul className="ac-list">
          {members.map((u) => (
            <li key={u.uid} className="ac-member">
              <button type="button" className="ac-row" onClick={() => openProfile(u.uid)}>
                <Avatar name={u.displayName} photo={u.photo} seed={u.uid} size={38} />
                <span className="ac-row-main"><span className="ac-row-title">{u.displayName}{u.uid === me.uid ? ' (vous)' : ''}</span><span className="ac-row-sub">@{u.handle}{ROLE[u.role] ? ' · ' + ROLE[u.role] : ''}</span></span>
              </button>
              {u.uid !== me.uid && u.role !== 'owner' && (
                <span className="ac-member-actions">
                  {conv.role === 'owner' && (u.role === 'admin'
                    ? <button type="button" className="ac-icon-btn" aria-label={`Retirer le rôle d’administrateur à ${u.displayName}`} onClick={() => run('conv.role', { uid: u.uid, role: 'member' }, 'Rôle retiré.')}><ShieldCheck size={18} className="on" /></button>
                    : <button type="button" className="ac-icon-btn" aria-label={`Nommer ${u.displayName} administrateur`} onClick={() => run('conv.role', { uid: u.uid, role: 'admin' }, 'Administrateur nommé.')}><ShieldCheck size={18} /></button>)}
                  {conv.canModerate && (conv.role === 'owner' || u.role === 'member') && (
                    <button type="button" className="ac-icon-btn" aria-label={`Retirer ${u.displayName}`} onClick={() => { if (window.confirm(`Retirer ${u.displayName} ? Il ne pourra plus revenir.`)) run('conv.remove', { uid: u.uid, ban: true }, 'Membre retiré.'); }}><UserMinus size={18} /></button>
                  )}
                </span>
              )}
            </li>
          ))}
        </ul>
      )}
    </Sheet>
  );
}

