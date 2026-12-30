'use client';
// Lecteur de message vocal intégré à la bulle (remplace <audio controls>).
//
// Pourquoi l'ancien lecteur affichait « 0:00 / 0:00 » :
//  - <audio preload="none"> ne lit aucune métadonnée avant la lecture ;
//  - les vocaux enregistrés en WebM (MediaRecorder) n'ont pas de durée dans
//    l'en-tête (Infinity) ;
//  - le lien signé changeait à chaque relecture de la liste (toutes les 10 s),
//    ce qui réinitialisait l'élément ;
//  - les contrôles natifs ajoutaient leur propre menu « ⋮ ».
// Ici : durée enregistrée à l'envoi (media.duration), sinon calculée au
// décodage ; fichier téléchargé une fois (progression affichée, blocage
// détecté), conservé en mémoire, puis lu localement ; lien stabilisé par
// ChatRoom (keepMediaUrls) et renouvelé sur échec (onStale).
import { useEffect, useRef, useState } from 'react';
import { Play, Pause, Loader2, RotateCw, Mic } from 'lucide-react';
import { Avatar } from './ui';
import { formatClock, pseudoPeaks, peaksFromSamples } from '@/lib/asrarChat/conversation';
import { readMedia, saveMedia, forgetMedia } from '@/lib/asrarChat/mediaStore';

const BARS = 44;
const STALL_MS = 20_000; // aucun octet reçu pendant 20 s : connexion jugée bloquée
const RATES = [1, 1.5, 2];
// Vitesse de lecture commune à tous les vocaux et retenue (comme WhatsApp) :
// choisie une fois, elle s'applique aux vocaux suivants et à la prochaine visite.
const RATE_KEY = 'ac-voice-rate';
const rateListeners = new Set<(r: number) => void>();
export function voiceRate(): number {
  try { const r = Number(localStorage.getItem(RATE_KEY)); return RATES.includes(r) ? r : 1; } catch { return 1; }
}
export function nextVoiceRate(r: number) { return RATES[(RATES.indexOf(r) + 1) % RATES.length]; }
function setVoiceRate(r: number) {
  try { localStorage.setItem(RATE_KEY, String(r)); } catch {}
  rateListeners.forEach((fn) => fn(r));
}
const MIME: Record<string, string> = { webm: 'audio/webm', ogg: 'audio/ogg', opus: 'audio/ogg', m4a: 'audio/mp4', mp4: 'audio/mp4', aac: 'audio/aac', mp3: 'audio/mpeg', wav: 'audio/wav' };

type Cached = { src: string; peaks?: number[]; duration?: number };
// Vocaux déjà téléchargés (par message) : relecture instantanée, même après
// fermeture et réouverture de la discussion. Doublé d'un rangement durable
// (lib/asrarChat/mediaStore.js) : dossier « Asrar Pro Audio » du téléphone
// dans l'application Android, cache du navigateur sinon.
const cache = new Map<string, Cached>();

/** Vocal déjà enregistré sur l'appareil → entrée mémoire (sans réseau). */
async function fromDisk(id: string, media: any): Promise<Cached | null> {
  const mem = cache.get(id);
  if (mem) return mem;
  const hit = await readMedia(id, media);
  if (!hit) return null;
  const entry: Cached = cache.get(id) || { src: URL.createObjectURL(hit.blob), peaks: hit.peaks, duration: hit.duration };
  cache.set(id, entry);
  // Dossier du téléphone : ni durée ni forme d'onde enregistrées → décodage.
  if (!entry.peaks) {
    const r = await analyse(hit.blob);
    if (r) { entry.peaks = r.peaks; entry.duration = entry.duration || r.duration; }
  }
  return entry;
}
let current: HTMLAudioElement | null = null; // un seul vocal à la fois

// Vocaux affichés : à la fin d'un vocal, le suivant de la même discussion
// (le premier qui le suit dans la page) démarre seul, comme sur WhatsApp.
type Player = { root: () => HTMLElement | null; play: () => void };
const players = new Set<Player>();
function playNext(from: HTMLElement | null) {
  const list = from?.closest('.ac-room-list');
  if (!from || !list) return;
  let next: Player | null = null;
  let nextEl: HTMLElement | null = null;
  for (const p of players) {
    const el = p.root();
    if (!el || !list.contains(el) || !(from.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING)) continue;
    if (!nextEl || el.compareDocumentPosition(nextEl) & Node.DOCUMENT_POSITION_FOLLOWING) { next = p; nextEl = el; }
  }
  if (!next || !nextEl) return;
  nextEl.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  next.play();
}

// ── Téléchargement automatique (comme WhatsApp) ────────────────────────────
// Un vocal qui apparaît à l'écran est téléchargé en arrière-plan puis rangé
// sur l'appareil : au toucher, il se lit tout de suite. Discret : un échec
// n'affiche rien (le toucher relance le téléchargement habituel, avec
// progression et messages d'erreur). Deux à la fois au plus ; désactivé en
// mode « Économiseur de données » ou si localStorage « ac-auto-voice » = "0".
const AUTO_PARALLEL = 2;
const AUTO_TIMEOUT_MS = 60_000;
const inflight = new Map<string, Promise<Cached | null>>();
let active = 0;
const waiting: (() => void)[] = [];
const slot = () => new Promise<void>((resolve) => {
  if (active < AUTO_PARALLEL) { active++; resolve(); } else waiting.push(() => { active++; resolve(); });
});
const release = () => { active--; waiting.shift()?.(); };

export function autoVoiceEnabled() {
  try {
    if ((navigator as any).connection?.saveData) return false;
    return localStorage.getItem('ac-auto-voice') !== '0';
  } catch { return true; }
}

const mimeOf = (media: any, res?: Response) => MIME[String(media.fmt || '').toLowerCase()] || res?.headers.get('content-type') || 'audio/webm';

/** Range un vocal téléchargé (mémoire + appareil) ; forme d'onde calculée. */
async function keep(id: string, media: any, blob: Blob): Promise<Cached> {
  const entry: Cached = { src: URL.createObjectURL(blob) };
  cache.set(id, entry);
  const r = await analyse(blob);
  if (r) { entry.peaks = r.peaks; entry.duration = r.duration; }
  saveMedia(id, media, blob, r || undefined);
  return entry;
}

function autoDownload(id: string, media: any, url: string): Promise<Cached | null> {
  const known = cache.get(id);
  if (known) return Promise.resolve(known);
  const pending = inflight.get(id);
  if (pending) return pending;
  const job = (async () => {
    try {
      const disk = await fromDisk(id, media);
      if (disk) return disk;
      await slot();
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), AUTO_TIMEOUT_MS);
      try {
        const res = await fetch(url, { signal: ctrl.signal, credentials: 'omit' });
        if (!res.ok) return null;
        const blob = new Blob([await res.blob()], { type: mimeOf(media, res) });
        return blob.size ? await keep(id, media, blob) : null;
      } catch {
        return null;
      } finally {
        clearTimeout(timer);
        release();
      }
    } finally {
      inflight.delete(id);
    }
  })();
  inflight.set(id, job);
  return job;
}

async function analyse(blob: Blob) {
  try {
    const Ctx = (window as any).AudioContext || (window as any).webkitAudioContext;
    if (!Ctx) return null;
    const ctx = new Ctx();
    try {
      const buf: AudioBuffer = await new Promise((resolve, reject) => {
        blob.arrayBuffer().then((ab) => {
          const p = ctx.decodeAudioData(ab, resolve, reject);
          if (p?.then) p.then(resolve, reject);
        }, reject);
      });
      return { peaks: peaksFromSamples(buf.getChannelData(0), BARS), duration: buf.duration };
    } finally { ctx.close?.().catch?.(() => {}); }
  } catch { return null; }
}

type Status = 'idle' | 'loading' | 'ready' | 'playing' | 'error';

export default function VoiceNote({ id, media, mine, author, onStale }: {
  id: string; media: any; mine?: boolean; author?: any; onStale?: (url: string) => Promise<void> | void;
}) {
  const hit = cache.get(id);
  const audioRef = useRef<HTMLAudioElement>(null);
  const srcRef = useRef<string>('');
  const urlRef = useRef<string>(media.url);
  urlRef.current = media.url;
  const abortRef = useRef<AbortController | null>(null);
  const pendingSeek = useRef<number | null>(null);
  const retryPending = useRef(false);
  const [status, setStatus] = useState<Status>('idle');
  const [pct, setPct] = useState<number | null>(null);
  const [error, setError] = useState('');
  const [time, setTime] = useState(0);
  // Durée de référence, la même pour le compteur et la forme d'onde : celle
  // du décodage (exacte) l'emporte sur la durée enregistrée, elle-même
  // préférée aux métadonnées du lecteur (fausses pour un WebM du micro sans
  // index : 8:23, 30:30… au fil des déplacements).
  const [duration, setDurationState] = useState<number>(hit?.duration || Number(media.duration) || 0);
  const exact = useRef(!!hit?.duration);
  const setDuration = (d: number, isExact = true) => {
    if (!(Number.isFinite(d) && d > 0)) return;
    if (isExact) exact.current = true;
    setDurationState(d);
  };
  // Position visée pendant un glissement (aucun déplacement réel avant le relâchement).
  const [drag, setDrag] = useState<number | null>(null);
  const bufferTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [peaks, setPeaks] = useState<number[]>(() => hit?.peaks || pseudoPeaks(id, BARS));
  const [rate, setRate] = useState(1);
  useEffect(() => {
    setRate(voiceRate());
    const fn = (r: number) => { setRate(r); if (audioRef.current) audioRef.current.playbackRate = r; };
    rateListeners.add(fn);
    return () => { rateListeners.delete(fn); };
  }, []);

  // Vocal déjà présent sur l'appareil : forme d'onde et durée réelles dès
  // l'affichage, et lecture sans téléchargement.
  useEffect(() => {
    if (hit) return;
    let alive = true;
    fromDisk(id, media).then((entry) => {
      if (!alive || !entry) return;
      if (entry.peaks) setPeaks(entry.peaks);
      if (entry.duration) setDuration(entry.duration);
    });
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- une seule lecture par message
  }, [id]);

  // Téléchargement automatique dès que le vocal approche de l'écran.
  const rootRef = useRef<HTMLDivElement>(null);
  const playRef = useRef<() => void>(() => {});
  useEffect(() => {
    const p: Player = { root: () => rootRef.current, play: () => playRef.current() };
    players.add(p);
    return () => { players.delete(p); };
  }, []);
  useEffect(() => {
    const el = rootRef.current;
    if (!el || cache.has(id) || !autoVoiceEnabled() || typeof IntersectionObserver === 'undefined') return;
    let alive = true;
    const io = new IntersectionObserver((entries) => {
      if (!entries.some((e) => e.isIntersecting)) return;
      io.disconnect();
      autoDownload(id, media, urlRef.current).then((entry) => {
        if (!alive || !entry) return;
        if (entry.peaks) setPeaks(entry.peaks);
        if (entry.duration) setDuration(entry.duration);
      });
    }, { rootMargin: '300px 0px' });
    io.observe(el);
    return () => { alive = false; io.disconnect(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- une fois par message
  }, [id]);

  useEffect(() => () => {
    abortRef.current?.abort();
    const a = audioRef.current;
    if (a && !a.paused) a.pause();
    if (current === a) current = null;
  }, []);

  const fail = (msg: string, stale = false) => {
    setStatus('error');
    setError(msg);
    if (stale) onStale?.(urlRef.current);
  };

  /** Télécharge le vocal (progression, blocage détecté) ; renvoie la source à lire. */
  const download = async (): Promise<string | null> => {
    const cached = await fromDisk(id, media);
    if (cached) return cached.src;
    // Téléchargement automatique en cours : on l'attend plutôt que de doubler.
    const pending = inflight.get(id);
    if (pending) {
      setStatus('loading'); setPct(null); setError('');
      const entry = await pending;
      if (entry) return entry.src;
    }
    setStatus('loading'); setPct(0); setError('');
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    let stall: ReturnType<typeof setTimeout>;
    const arm = () => { clearTimeout(stall); stall = setTimeout(() => ctrl.abort('stall'), STALL_MS); };
    arm();
    try {
      const res = await fetch(urlRef.current, { signal: ctrl.signal, credentials: 'omit' });
      if (!res.ok) { fail(res.status === 404 ? 'Vocal introuvable.' : 'Lien expiré. Touchez pour réessayer.', true); return null; }
      const total = Number(res.headers.get('content-length')) || Number(media.bytes) || 0;
      const type = mimeOf(media, res);
      let blob: Blob;
      const reader = res.body?.getReader?.();
      if (reader) {
        const chunks: BlobPart[] = [];
        let got = 0;
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          chunks.push(value); got += value.length; arm();
          if (total) setPct(Math.min(99, Math.round((got / total) * 100)));
        }
        blob = new Blob(chunks, { type });
      } else {
        blob = new Blob([await res.blob()], { type });
      }
      const entry: Cached = { src: URL.createObjectURL(blob) };
      cache.set(id, entry);
      analyse(blob).then((r) => {
        saveMedia(id, media, blob, r || undefined);
        if (!r) return;
        entry.peaks = r.peaks; entry.duration = r.duration;
        setPeaks(r.peaks);
        if (Number.isFinite(r.duration) && r.duration > 0) setDuration(r.duration);
      });
      return entry.src;
    } catch {
      if (ctrl.signal.aborted) {
        if (ctrl.signal.reason === 'stall') fail('Connexion trop lente. Touchez pour réessayer.');
        else setStatus('idle');
        return null;
      }
      if (typeof navigator !== 'undefined' && navigator.onLine === false) { fail('Hors connexion. Touchez pour réessayer.'); return null; }
      // Téléchargement refusé par le navigateur (CORS) : lecture en continu.
      return urlRef.current;
    } finally {
      clearTimeout(stall!);
      if (abortRef.current === ctrl) abortRef.current = null;
      setPct(null);
    }
  };

  const play = async () => {
    const a = audioRef.current;
    if (!a) return;
    if (!srcRef.current) {
      const src = await download();
      if (!src) return;
      srcRef.current = src;
      a.src = src;
    }
    a.playbackRate = voiceRate();
    if (pendingSeek.current !== null) {
      const t = pendingSeek.current;
      pendingSeek.current = null;
      if (a.readyState >= 1) a.currentTime = t;
      else a.addEventListener('loadedmetadata', () => { a.currentTime = t; }, { once: true });
    }
    if (current && current !== a) current.pause();
    current = a;
    try { await a.play(); }
    catch (e: any) {
      if (e?.name === 'AbortError') return;
      fail(e?.name === 'NotSupportedError' ? 'Format non lu par cet appareil.' : 'Lecture impossible. Touchez pour réessayer.');
    }
  };

  playRef.current = () => { play(); };

  const toggle = () => {
    const a = audioRef.current;
    if (!a) return;
    if (status === 'error') { retry(); return; }
    if (status === 'loading' && abortRef.current) { abortRef.current.abort(); return; }
    if (!a.paused) a.pause(); else play();
  };

  // Réessai : on oublie la source, on demande un lien neuf, puis on relance.
  const retry = async () => {
    const a = audioRef.current;
    cache.delete(id);
    await forgetMedia(id, media);
    srcRef.current = '';
    a?.removeAttribute('src');
    setError(''); setStatus('loading');
    retryPending.current = true;
    const before = urlRef.current;
    try { await onStale?.(before); } catch {}
    setTimeout(() => { if (retryPending.current) { retryPending.current = false; play(); } }, 60);
  };
  useEffect(() => {
    if (retryPending.current) { retryPending.current = false; play(); }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- relance uniquement à l'arrivée d'un lien neuf
  }, [media.url]);

  const known = duration || 0;
  // Métadonnées du lecteur : seulement si aucune autre durée n'est connue.
  const metaDuration = (d: number) => { if (!known) setDuration(d, false); };
  const clampTime = (t: number) => Math.max(0, known ? Math.min(t, known) : t);
  const pos = drag !== null ? drag * known : clampTime(time);
  const frac = known ? Math.min(1, pos / known) : 0;

  /** Applique une position (fraction) une seule fois, sans changer lecture/pause. */
  const commit = (f: number) => {
    f = Math.max(0, Math.min(1, f));
    if (!known) return;
    // Pas tout à fait la fin : sinon le vocal se termine et repart à zéro.
    const t = Math.min(f * known, Math.max(0, known - 0.25));
    setTime(t);
    const a = audioRef.current;
    if (a && srcRef.current && a.readyState >= 1) { a.currentTime = t; pendingSeek.current = null; }
    else pendingSeek.current = t; // appliqué à la prochaine lecture
  };
  const fromPointer = (e: React.PointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    return (e.clientX - r.left) / r.width;
  };

  const cycleRate = () => {
    setVoiceRate(nextVoiceRate(rate));
  };

  const label = status === 'playing' ? 'Mettre en pause' : status === 'error' ? 'Réessayer' : status === 'loading' ? 'Annuler le téléchargement' : 'Lire le message vocal';
  const shown = drag !== null || status === 'playing' || time > 0 ? pos : known;
  // Présentation WhatsApp : photo de l'expéditeur (pastille micro) côté
  // extérieur — à gauche pour mes vocaux, à droite pour les autres —,
  // remplacée par la vitesse de lecture pendant l'écoute ; durée sous l'onde,
  // l'heure du message sur la même ligne (à droite, posée par la bulle).
  // Pendant l'écoute (ou en pause au milieu) : bouton de vitesse 1× → 1,5× → 2×.
  const speed = status === 'playing' || time > 0;
  const side = (
    <span className="ac-voice-side">
      {speed
        ? <button type="button" className="ac-voice-rate" onClick={cycleRate} aria-label={`Vitesse de lecture ${rate}×`}>{String(rate).replace('.', ',')}×</button>
        : <><Avatar name={author?.displayName} photo={author?.photo} seed={author?.uid} size={44} /><Mic size={16} className="ac-voice-mic" aria-hidden="true" /></>}
    </span>
  );
  return (
    <div ref={rootRef} className={'ac-voice' + (mine ? ' mine' : '') + (status === 'error' ? ' error' : '')} dir="ltr">
      {mine && side}
      <button type="button" className="ac-voice-btn" aria-label={label} onClick={toggle}>
        {status === 'loading' ? <Loader2 size={26} className="ac-spin" aria-hidden="true" />
          : status === 'playing' ? <Pause size={28} fill="currentColor" strokeWidth={0} aria-hidden="true" />
          : status === 'error' ? <RotateCw size={24} aria-hidden="true" />
          : <Play size={30} fill="currentColor" strokeWidth={0} aria-hidden="true" />}
      </button>
      <div className="ac-voice-main">
        <div className={'ac-voice-wave' + (drag !== null ? ' scrubbing' : '')} role="slider" tabIndex={0}
          aria-label="Position dans le vocal" aria-valuemin={0} aria-valuemax={Math.round(known)} aria-valuenow={Math.round(pos)}
          aria-valuetext={`${formatClock(pos)} sur ${formatClock(known)}`}
          onPointerDown={(e) => { e.stopPropagation(); if (!known) return; e.currentTarget.setPointerCapture?.(e.pointerId); setDrag(fromPointer(e)); }}
          onPointerMove={(e) => { if (drag !== null) setDrag(fromPointer(e)); }}
          onPointerUp={(e) => { if (drag === null) return; const f = fromPointer(e); setDrag(null); commit(f); }}
          onPointerCancel={() => setDrag(null)}
          onKeyDown={(e) => {
            if (!known) return;
            if (e.key === 'ArrowRight') { e.preventDefault(); commit((pos + 5) / known); }
            if (e.key === 'ArrowLeft') { e.preventDefault(); commit((pos - 5) / known); }
          }}>
          {peaks.map((p, i) => (
            <span key={i} className={(i + 0.5) / peaks.length <= frac ? 'on' : ''} style={{ height: `${Math.round(p * 100)}%` }} />
          ))}
          <i className="ac-voice-knob" style={{ left: `${frac * 100}%` }} aria-hidden="true" />
        </div>
        <div className="ac-voice-sub" aria-live="polite">
          <span className="ac-voice-time">{known || time ? formatClock(shown) : '–:––'}</span>
          {status === 'error' ? <span className="ac-voice-err">{error}</span>
            : status === 'loading' ? <span className="ac-voice-load">{pct !== null && pct > 0 ? `Téléchargement ${pct} %` : 'Chargement…'}</span>
            : null}
        </div>
      </div>
      {!mine && side}
      <audio ref={audioRef} preload="none" hidden
        onPlay={(e) => { if (e.currentTarget.playbackRate !== rate) e.currentTarget.playbackRate = rate; setStatus('playing'); }}
        onPause={() => setStatus((s) => (s === 'playing' ? 'ready' : s))}
        onWaiting={() => {
          // Attente brève (déplacement dans le fichier) : pas d'indicateur de chargement.
          if (bufferTimer.current) clearTimeout(bufferTimer.current);
          bufferTimer.current = setTimeout(() => setStatus((s) => (s === 'playing' ? 'loading' : s)), 700);
        }}
        onPlaying={() => { if (bufferTimer.current) clearTimeout(bufferTimer.current); setStatus('playing'); }}
        onSeeked={() => { if (bufferTimer.current) clearTimeout(bufferTimer.current); setStatus((s) => (s === 'loading' && audioRef.current && !audioRef.current.paused ? 'playing' : s)); }}
        onTimeUpdate={(e) => { if (bufferTimer.current) clearTimeout(bufferTimer.current); setTime(clampTime(e.currentTarget.currentTime)); }}
        onLoadedMetadata={(e) => metaDuration(e.currentTarget.duration)}
        onDurationChange={(e) => metaDuration(e.currentTarget.duration)}
        onEnded={(e) => {
          // Fin réelle : corrige une durée qui n'a pas été décodée.
          const t = e.currentTarget.currentTime;
          if (!exact.current && t > 0.5 && Number.isFinite(t)) setDuration(t, false);
          setTime(0); setStatus('ready');
          playNext(rootRef.current);
        }}
        onError={() => { if (srcRef.current) fail(srcRef.current.startsWith('blob:') ? 'Format non lu par cet appareil.' : 'Lecture impossible. Touchez pour réessayer.', !srcRef.current.startsWith('blob:')); }} />
    </div>
  );
}
