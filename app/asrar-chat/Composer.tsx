'use client';
// Barre de saisie d'Asrar Chat.
//  • Trombone : menu Document, Photo (appareil), Galerie, Sondage, et pour
//    le propriétaire / les administrateurs d'un groupe ou d'une chaîne,
//    Message gratuit ou payant.
//  • Emoji : panneau d'emojis (insérés dans le texte) et de stickers (envoyés).
//  • « @ » dans un groupe : liste des membres à mentionner (pseudonyme
//    inséré, la personne citée est notifiée).
//  • Micro : enregistrement avec pause / reprise, écoute avant envoi.
//  • Chaque envoi passe par la file de la discussion (`queue`) : bulle « en
//    cours d'envoi » immédiate, coche à la confirmation, « Réessayer » en cas
//    d'échec.
import { useEffect, useRef, useState } from 'react';
import {
  Send, Paperclip, Mic, X, Reply, Pencil, Trash2, Loader2, Check, Smile, Keyboard, Pause, Play,
  FileText, Camera, Image as ImageIcon, BarChart3, Lock,
} from 'lucide-react';
import { ac } from '@/lib/asrarChat/client';
import { VOICE_BITRATE, VOICE_CONSTRAINTS } from '@/lib/asrarChat/compress';
import { uploadAsset } from '@/lib/asrarChat/upload';
import { sendTyping } from '@/lib/asrarChat/live';
import { formatClock } from '@/lib/asrarChat/conversation';
import { activeMention, insertMention } from '@/lib/asrarChat/logic';
import { useAc } from './context';
import EmojiPanel from './EmojiPanel';
import { PollSheet } from './Poll';
import PaidMessageSheet from './PaidMessageSheet';
import AttachConfirm from './AttachConfirm';
import { Avatar } from './ui';

export type QueueItem = { kind: 'text' | 'voice' | 'file' | 'sticker' | 'poll'; label: string; text?: string; sticker?: string; replyTo?: string };
export type Queue = (item: QueueItem, job: (progress: (n: number) => void) => Promise<void>) => void;

const KIND_LABEL: Record<string, string> = { image: 'Photo', video: 'Vidéo', audio: 'Message vocal', document: 'Document', post: 'Publication', poll: 'Sondage', sticker: 'Sticker' };
const REC_MAX_S = 15 * 60;
const DOC_ACCEPT = '.pdf,.epub,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt,.zip,audio/*';

type Rec = {
  recorder: MediaRecorder; stream: MediaStream; chunks: Blob[];
  activeMs: number; resumedAt: number | null; replyId?: string;
};

/** Lecteur de l'enregistrement en pause (écoute avant envoi). */
function RecPreview({ src, seconds }: { src: string; seconds: number }) {
  const ref = useRef<HTMLAudioElement>(null);
  const [playing, setPlaying] = useState(false);
  const [t, setT] = useState(0);
  const frac = seconds ? Math.min(1, t / seconds) : 0;
  return (
    <span className="ac-rec-preview">
      <button type="button" className="ac-icon-btn" aria-label={playing ? 'Mettre l’écoute en pause' : 'Écouter l’enregistrement'}
        onClick={() => { const a = ref.current; if (!a) return; if (a.paused) a.play().catch(() => {}); else a.pause(); }}>
        {playing ? <Pause size={20} /> : <Play size={20} />}
      </button>
      <span className="ac-rec-track" aria-hidden="true"><span style={{ width: frac * 100 + '%' }} /></span>
      <span className="ac-rec-time">{formatClock(playing || t ? t : seconds)}</span>
      <audio ref={ref} src={src} hidden onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)}
        onEnded={() => { setPlaying(false); setT(0); }} onTimeUpdate={(e) => setT(e.currentTarget.currentTime)} />
    </span>
  );
}

export default function Composer({ cid, conv, replyTo, editing, quoteName, onCancelReply, onCancelEdit, onSent, queue }: {
  cid: string; conv: any; replyTo: any; editing: any; quoteName: string;
  onCancelReply: () => void; onCancelEdit: () => void; onSent: () => Promise<void>; queue: Queue;
}) {
  const { me, notify } = useAc();
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [menu, setMenu] = useState(false);
  const [pending, setPending] = useState<File | null>(null); // fichier en attente de confirmation
  const [emoji, setEmoji] = useState(false);
  const [sheet, setSheet] = useState<null | 'poll' | 'paid'>(null);
  const [rec, setRec] = useState<Rec | null>(null);
  const [paused, setPaused] = useState<{ url: string; seconds: number } | null>(null);
  const [elapsed, setElapsed] = useState(0);
  const cancelled = useRef(false);
  const docRef = useRef<HTMLInputElement>(null);
  const cameraRef = useRef<HTMLInputElement>(null);
  const galleryRef = useRef<HTMLInputElement>(null);
  const areaRef = useRef<HTMLTextAreaElement>(null);
  const canSell = conv?.type !== 'dm' && !!conv?.canModerate;

  // ── Mentions « @ » (groupes) ────────────────────────────────────────────
  const [caret, setCaret] = useState(0);
  const [people, setPeople] = useState<any[] | null>(null);
  const [pick, setPick] = useState(0);
  const loadingPeople = useRef(false);
  const mention = conv?.type === 'group' ? activeMention(text, caret) : null;
  useEffect(() => { setPeople(null); loadingPeople.current = false; }, [cid]);
  useEffect(() => {
    if (!mention || people || loadingPeople.current) return;
    loadingPeople.current = true;
    ac('conv.mentionables', { cid }).then((r) => setPeople(r.members || [])).catch(() => { loadingPeople.current = false; });
  }, [mention, people, cid]);
  const q = mention?.query || '';
  const matches = mention && people ? people.filter((p) => !q || p.handle.includes(q) || String(p.displayName).toLowerCase().includes(q))
    .sort((a, b) => Number(!a.handle.startsWith(q)) - Number(!b.handle.startsWith(q))).slice(0, 6) : [];
  useEffect(() => { setPick(0); }, [q]);
  const chooseMention = (handle: string) => {
    const next = insertMention(text, caret, handle);
    setText(next.text);
    setCaret(next.caret);
    requestAnimationFrame(() => { const el = areaRef.current; if (el) { el.focus(); el.setSelectionRange(next.caret, next.caret); } });
  };
  const syncCaret = (el: HTMLTextAreaElement) => setCaret(el.selectionStart ?? el.value.length);

  useEffect(() => { if (editing) { setText(editing.text || ''); areaRef.current?.focus(); } }, [editing]);
  useEffect(() => { if (replyTo) areaRef.current?.focus(); }, [replyTo]);
  // Champ qui grandit avec le texte (jusqu'au max-height CSS).
  useEffect(() => {
    const el = areaRef.current;
    if (el) { el.style.height = 'auto'; el.style.height = el.scrollHeight + 'px'; }
  }, [text]);

  // ── Vocal ────────────────────────────────────────────────────────────────
  const recSeconds = (r: Rec) => (r.activeMs + (r.resumedAt ? Date.now() - r.resumedAt : 0)) / 1000;
  useEffect(() => {
    if (!rec) return undefined;
    const t = setInterval(() => {
      const s = recSeconds(rec);
      setElapsed(s);
      if (s >= REC_MAX_S && rec.recorder.state !== 'inactive') finish(false);
    }, 250);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- chronomètre de l'enregistrement en cours
  }, [rec]);
  // Quitter la discussion pendant un enregistrement : rien n'est envoyé.
  const recRef = useRef<Rec | null>(null);
  recRef.current = rec;
  useEffect(() => () => {
    const r = recRef.current;
    if (r && r.recorder.state !== 'inactive') { cancelled.current = true; r.recorder.stop(); }
  }, []);
  useEffect(() => () => { if (paused) URL.revokeObjectURL(paused.url); }, [paused]);

  const startRecording = async () => {
    setEmoji(false); setMenu(false);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: VOICE_CONSTRAINTS });
      const type = ['audio/webm;codecs=opus', 'audio/ogg;codecs=opus', 'audio/mp4'].find((t) => (window as any).MediaRecorder?.isTypeSupported?.(t)) || '';
      const recorder = new MediaRecorder(stream, { ...(type ? { mimeType: type } : {}), audioBitsPerSecond: VOICE_BITRATE });
      const r: Rec = { recorder, stream, chunks: [], activeMs: 0, resumedAt: Date.now(), replyId: replyTo?.id };
      cancelled.current = false;
      recorder.ondataavailable = (e) => { if (e.data.size) r.chunks.push(e.data); };
      recorder.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        const secs = Math.round(recSeconds(r));
        setRec(null); setPaused(null); setElapsed(0);
        if (cancelled.current) return;
        if (secs < 1) { notify('Vocal trop court : enregistrez au moins une seconde.', 'error'); return; }
        const mime = recorder.mimeType || 'audio/webm';
        const ext = mime.includes('ogg') ? 'ogg' : mime.includes('mp4') ? 'm4a' : 'webm';
        const file = new File(r.chunks, `vocal.${ext}`, { type: mime.split(';')[0] });
        queue({ kind: 'voice', label: `Message vocal · ${formatClock(secs)}`, replyTo: r.replyId }, async (progress) => {
          const asset = await uploadAsset(file, { visibility: 'private', rt: 'video', duration: secs, onProgress: progress });
          await ac('msg.send', { cid, replyTo: r.replyId, asset: { ...asset, audio: true } });
        });
        onCancelReply();
      };
      recorder.start(1000);
      setElapsed(0);
      setRec(r);
    } catch {
      notify('Micro indisponible : autorisez l’accès au microphone.', 'error');
    }
  };

  // Pause : l'enregistrement s'arrête sans être perdu ; on peut l'écouter.
  const pause = () => {
    if (!rec || rec.recorder.state !== 'recording') return;
    rec.recorder.pause();
    if (rec.resumedAt) { rec.activeMs += Date.now() - rec.resumedAt; rec.resumedAt = null; }
    const seconds = rec.activeMs / 1000;
    setElapsed(seconds);
    const once = () => {
      rec.recorder.removeEventListener('dataavailable', once);
      setPaused({ url: URL.createObjectURL(new Blob(rec.chunks, { type: rec.recorder.mimeType || 'audio/webm' })), seconds });
    };
    rec.recorder.addEventListener('dataavailable', once);
    try { rec.recorder.requestData(); } catch { once(); }
  };
  const resume = () => {
    if (!rec || rec.recorder.state !== 'paused') return;
    rec.resumedAt = Date.now();
    rec.recorder.resume();
    setPaused(null);
  };
  const finish = (cancel: boolean) => {
    cancelled.current = cancel;
    const r = recRef.current;
    if (r && r.recorder.state !== 'inactive') {
      if (r.resumedAt) { r.activeMs += Date.now() - r.resumedAt; r.resumedAt = null; }
      r.recorder.stop();
    }
  };

  // ── Texte, fichiers, stickers, sondages ─────────────────────────────────
  const send = async () => {
    const value = text.trim();
    if (!value) return;
    if (editing) {
      setBusy(true);
      try { await ac('msg.edit', { cid, mid: editing.id, text: value }); setText(''); await onSent(); }
      catch (e: any) { notify(e.message, 'error'); }
      finally { setBusy(false); }
      return;
    }
    const replyId = replyTo?.id;
    setText('');
    setEmoji(false);
    onCancelReply();
    queue({ kind: 'text', label: value, text: value, replyTo: replyId }, async () => {
      await ac('msg.send', { cid, text: value, replyTo: replyId });
    });
  };

  // Fichier choisi : rien ne part avant la confirmation (AttachConfirm).
  const attach = (file: File | undefined, input: HTMLInputElement | null) => {
    setMenu(false);
    if (input) input.value = '';
    if (file) setPending(file);
  };

  const sendFile = (file: File, caption: string) => {
    setPending(null);
    const replyId = replyTo?.id;
    const kind = file.type.startsWith('image/') ? 'Photo' : file.type.startsWith('video/') ? 'Vidéo' : 'Document';
    queue({ kind: 'file', label: `${kind} · ${file.name}`, replyTo: replyId }, async (progress) => {
      const asset: any = await uploadAsset(file, { visibility: 'private', onProgress: progress });
      if (file.type.startsWith('audio/')) asset.audio = true;
      await ac('msg.send', { cid, replyTo: replyId, asset, ...(caption ? { text: caption } : {}) });
    });
    onCancelReply();
  };

  const sendSticker = (id: string) => {
    const replyId = replyTo?.id;
    setEmoji(false);
    onCancelReply();
    queue({ kind: 'sticker', label: 'Sticker', sticker: id, replyTo: replyId }, async () => {
      await ac('msg.send', { cid, sticker: id, replyTo: replyId });
    });
  };

  const sendPoll = async (poll: any) => {
    try { await ac('msg.send', { cid, poll }); await onSent(); notify('Sondage envoyé.', 'success'); return true; }
    catch (e: any) { notify(e.message, 'error'); return false; }
  };

  const insertEmoji = (e: string) => {
    const el = areaRef.current;
    const start = el?.selectionStart ?? text.length;
    const end = el?.selectionEnd ?? text.length;
    const next = text.slice(0, start) + e + text.slice(end);
    setText(next);
    requestAnimationFrame(() => { if (el) { el.selectionStart = el.selectionEnd = start + e.length; } });
  };

  const recording = !!rec;
  return (
    <div className="ac-composer-wrap">
      {(replyTo || editing) && (
        <div className="ac-composer-ctx">
          {editing ? <Pencil size={16} aria-hidden="true" /> : <Reply size={16} aria-hidden="true" />}
          <span><strong dir="auto">{editing ? 'Modifier le message' : `Réponse à ${quoteName}`}</strong>{replyTo && <small dir="auto">{replyTo.text || KIND_LABEL[replyTo.media?.kind] || (replyTo.poll ? 'Sondage' : replyTo.sticker ? 'Sticker' : 'Pièce jointe')}</small>}</span>
          <button type="button" className="ac-icon-btn" aria-label="Annuler" onClick={() => { if (editing) { setText(''); onCancelEdit(); } else onCancelReply(); }}><X size={18} /></button>
        </div>
      )}
      {mention && matches.length > 0 && !recording && (
        <ul className="ac-mention-list" role="listbox" aria-label="Mentionner un membre">
          {matches.map((p, i) => (
            <li key={p.uid} role="option" aria-selected={i === pick}>
              <button type="button" className={i === pick ? 'on' : ''} onMouseDown={(e) => e.preventDefault()} onClick={() => chooseMention(p.handle)}>
                <Avatar name={p.displayName} photo={p.photo} seed={p.uid} size={32} />
                <span><strong dir="auto">{p.displayName}</strong><small>@{p.handle}</small></span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {menu && !recording && (
        <div className="ac-attach-menu" role="menu" aria-label="Joindre">
          <button type="button" role="menuitem" onClick={() => docRef.current?.click()}><span className="i doc"><FileText size={22} /></span>Document</button>
          <button type="button" role="menuitem" onClick={() => cameraRef.current?.click()}><span className="i cam"><Camera size={22} /></span>Photo</button>
          <button type="button" role="menuitem" onClick={() => galleryRef.current?.click()}><span className="i gal"><ImageIcon size={22} /></span>Galerie</button>
          <button type="button" role="menuitem" onClick={() => { setMenu(false); setSheet('poll'); }}><span className="i poll"><BarChart3 size={22} /></span>Sondage</button>
          {canSell && <button type="button" role="menuitem" onClick={() => { setMenu(false); setSheet('paid'); }}><span className="i paid"><Lock size={22} /></span>Gratuit ou payant</button>}
        </div>
      )}
      <input ref={docRef} type="file" hidden accept={DOC_ACCEPT} onChange={(e) => attach(e.target.files?.[0], e.target)} />
      <input ref={cameraRef} type="file" hidden accept="image/*" capture="environment" onChange={(e) => attach(e.target.files?.[0], e.target)} />
      <input ref={galleryRef} type="file" hidden accept="image/*,video/*" onChange={(e) => attach(e.target.files?.[0], e.target)} />
      <form className="ac-composer" onSubmit={(e) => { e.preventDefault(); send(); }}>
        {recording ? (
          <>
            <button type="button" className="ac-icon-btn ac-rec-cancel" aria-label="Annuler le vocal" onClick={() => finish(true)}><Trash2 size={21} /></button>
            {paused ? (
              <RecPreview src={paused.url} seconds={paused.seconds} />
            ) : (
              <span className="ac-recording" role="timer" aria-live="off">
                <span className="ac-rec-dot" aria-hidden="true" />
                <span className="ac-rec-time">{formatClock(elapsed)}</span>
                <span className="ac-rec-hint">Enregistrement…</span>
              </span>
            )}
            {paused
              ? <button type="button" className="ac-icon-btn ac-rec-toggle" aria-label="Reprendre l’enregistrement" onClick={resume}><Mic size={21} /></button>
              : <button type="button" className="ac-icon-btn ac-rec-toggle" aria-label="Mettre l’enregistrement en pause" onClick={pause}><Pause size={21} /></button>}
            <button type="button" className="ac-send" aria-label="Envoyer le vocal" onClick={() => finish(false)}><Send size={20} /></button>
          </>
        ) : (
          <>
            {!editing && (
              <button type="button" className={'ac-icon-btn' + (menu ? ' on' : '')} aria-label="Joindre" aria-expanded={menu} aria-haspopup="menu" disabled={busy}
                onClick={() => { setMenu((v) => !v); setEmoji(false); }}><Paperclip size={21} /></button>
            )}
            <div className="ac-field-wrap">
              <button type="button" className="ac-icon-btn ac-emoji-btn" aria-label={emoji ? 'Afficher le clavier' : 'Emojis et stickers'} aria-expanded={emoji}
                onClick={() => { setMenu(false); setEmoji((v) => { if (v) areaRef.current?.focus(); return !v; }); }}>
                {emoji ? <Keyboard size={20} /> : <Smile size={20} />}
              </button>
              <textarea ref={areaRef} value={text} rows={1} placeholder="Message" aria-label="Message" maxLength={4000} dir="auto"
                onFocus={() => { setEmoji(false); setMenu(false); }}
                onChange={(e) => { setText(e.target.value); syncCaret(e.target); if (e.target.value) sendTyping(cid, me.uid); }}
                onSelect={(e) => syncCaret(e.currentTarget)}
                onKeyDown={(e) => {
                  if (matches.length) {
                    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); setPick((i) => (i + (e.key === 'ArrowDown' ? 1 : matches.length - 1)) % matches.length); return; }
                    if (e.key === 'Tab' || (e.key === 'Enter' && !e.shiftKey)) { e.preventDefault(); chooseMention(matches[Math.min(pick, matches.length - 1)].handle); return; }
                  }
                  if (e.key === 'Enter' && !e.shiftKey && window.matchMedia('(pointer: fine)').matches) { e.preventDefault(); send(); } }} />
            </div>
            {text.trim() || editing ? (
              <button type="submit" className="ac-send" aria-label={editing ? 'Enregistrer' : 'Envoyer'} disabled={busy}>{busy ? <Loader2 size={20} className="ac-spin" /> : editing ? <Check size={20} /> : <Send size={20} />}</button>
            ) : (
              <button type="button" className="ac-send" aria-label="Enregistrer un message vocal" disabled={busy} onClick={startRecording}><Mic size={20} /></button>
            )}
          </>
        )}
      </form>
      {emoji && !recording && <EmojiPanel onEmoji={insertEmoji} onSticker={editing ? undefined : sendSticker} />}
      {pending && <AttachConfirm file={pending} to={conv?.title || ''} onCancel={() => setPending(null)} onConfirm={(caption) => sendFile(pending, caption)} />}
      {sheet === 'poll' && <PollSheet onClose={() => setSheet(null)} onSubmit={sendPoll} />}
      {sheet === 'paid' && <PaidMessageSheet cid={cid} onClose={() => setSheet(null)} onSent={onSent} />}
    </div>
  );
}
