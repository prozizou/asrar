'use client';
// « Chercher un PM dans le Coran » (module Abajad, forfait 1 An) : à partir
// d'un nombre et d'un système (Maghrébi, Mashreqi ou personnel), tous les
// mots, tronçons de verset, versets et sourates du Coran de même valeur
// (lib/quranSearch.js), le passage trouvé surligné dans son verset.
// Lien direct possible : /abajad/recherche?v=1026&s=magh.
import '../abajad.css';
import Link from 'next/link';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, Check, Copy, Search } from 'lucide-react';
import { useAccess } from '@/components/AccessProvider';
import { PREMIUM_LEVEL } from '@/lib/access';
import { loadQuranUthmani } from '@/lib/quranUthmani';
import { loadSystems } from '@/lib/abajadSystems';
import { buildQuranIndex, searchQuranByValue } from '@/lib/quranSearch';

type System = { id: string; name: string; values: Record<string, number> };
type Verse = { surah: number; surahName: string; englishName: string; ayah: number; global: number; tokens: string[]; wordTokens: number[]; words: string[] };
type Index = { verses: Verse[] };
type Result = {
  words: { v: number; idx: number[] }[];
  wordForms: { form: string; count: number }[];
  wordHits: number;
  segments: { v: number; from: number; to: number }[];
  openSegments: { v: number; from: number; to: number }[];
  verses: number[];
  surahs: { number: number; name: string; englishName: string }[];
};

const PAGE = 30;
const fmt = (n: number) => n.toLocaleString('fr-FR');

// Texte surligné d'un verset : les passages marqués consécutifs, séparés par « … ».
function markedText(verse: Verse, marks: Set<number>) {
  const runs: string[] = [];
  let run = '';
  verse.tokens.forEach((t, i) => {
    if (marks.has(i)) run += t;
    else if (run) { runs.push(run.trim()); run = ''; }
  });
  if (run) runs.push(run.trim());
  return runs.filter(Boolean).join(' … ');
}

async function copyText(text: string) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    // Navigateur sans accès au presse-papiers (WebView ancienne, http) : copie à l'ancienne.
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    let ok = false;
    try { ok = document.execCommand('copy'); } catch {}
    ta.remove();
    return ok;
  }
}

function VerseCard({ verse, marks, kind }: { verse: Verse; marks: Set<number>; kind: 'mot' | 'tronçon' | 'verset' }) {
  const [copied, setCopied] = useState<'ok' | 'fail' | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

  async function onCopy() {
    const ok = await copyText(markedText(verse, marks));
    setCopied(ok ? 'ok' : 'fail');
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setCopied(null), 2000);
  }

  const label = kind === 'mot' ? (marks.size > 1 ? 'Copier les mots' : 'Copier le mot') : `Copier le ${kind}`;
  return (
    <li className="qsr-item">
      <p className="qsr-ref">
        <span lang="ar" dir="rtl">{verse.surahName}</span>
        <span>Sourate {verse.surah} · verset {verse.ayah}</span>
      </p>
      <p className="qs-ayah-text" lang="ar" dir="rtl">
        {verse.tokens.map((t, i) => (marks.has(i) ? <mark key={i} className="qsr-mark">{t}</mark> : <span key={i}>{t}</span>))}
      </p>
      <button
        type="button"
        className={'qsr-copy' + (copied === 'ok' ? ' is-done' : '')}
        aria-label={`${label}, sourate ${verse.surah} verset ${verse.ayah}`}
        onClick={onCopy}
      >
        {copied === 'ok' ? <Check size={15} aria-hidden="true" /> : <Copy size={15} aria-hidden="true" />}
        <span aria-live="polite">{copied === 'ok' ? 'Copié' : copied === 'fail' ? 'Copie impossible' : label}</span>
      </button>
    </li>
  );
}

function Section({ title, count, children, shown, onMore, hint }: {
  title: string; count: number; children: React.ReactNode; shown: number; onMore: () => void; hint?: React.ReactNode;
}) {
  return (
    <section className="qsr-section" aria-label={title}>
      <h2 className="qsr-title">{title} <span className="qsr-count">{fmt(count)}</span></h2>
      {hint && <p className="abajad-muted qsr-hint">{hint}</p>}
      {count ? children : <p className="abajad-muted">Aucun résultat.</p>}
      {count > shown && (
        <button type="button" className="abajad-secondary qsr-more" onClick={onMore}>
          Afficher plus ({fmt(count - shown)} restants)
        </button>
      )}
    </section>
  );
}

export default function QuranValueSearchPage() {
  const { ensureAccess } = useAccess() as unknown as { ensureAccess: (minLevel?: number) => Promise<boolean> };
  const [systems, setSystems] = useState<System[]>([]);
  const [system, setSystem] = useState('magh');
  const [input, setInput] = useState('');
  const [withBasmala, setWithBasmala] = useState(false);
  const [surahs, setSurahs] = useState<any[] | null>(null);
  const [state, setState] = useState<'idle' | 'loading' | 'error'>('idle');
  const [query, setQuery] = useState<{ value: number; system: string } | null>(null);
  const [shown, setShown] = useState({ words: PAGE, segments: PAGE, open: PAGE, verses: PAGE });
  const autoRun = useRef(false);

  useEffect(() => {
    setSystems(loadSystems() as System[]);
    const params = new URLSearchParams(window.location.search);
    const v = params.get('v');
    const s = params.get('s');
    if (s) setSystem(s);
    if (v && /^\d+$/.test(v)) {
      setInput(v);
      autoRun.current = true;
    }
  }, []);

  const index = useMemo(() => (surahs ? (buildQuranIndex(surahs, { withBasmala }) as Index) : null), [surahs, withBasmala]);

  const systemArg = (key: string) => {
    if (key === 'magh' || key === 'mash') return key;
    const found = systems.find((x) => x.id === key);
    return found ? { id: found.id, values: found.values } : 'magh';
  };

  const result = useMemo(
    () => (index && query ? (searchQuranByValue(index, query.value, systemArg(query.system)) as Result) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- systemArg ne dépend que de systems
    [index, query, systems],
  );

  async function run() {
    const value = Number(input);
    if (!Number.isInteger(value) || value <= 0) return;
    const ok = await ensureAccess(PREMIUM_LEVEL);
    if (!ok) return;
    if (!surahs) {
      setState('loading');
      const data = await loadQuranUthmani();
      if (!data) { setState('error'); return; }
      setSurahs(data);
      setState('idle');
    }
    setShown({ words: PAGE, segments: PAGE, open: PAGE, verses: PAGE });
    setQuery({ value, system });
  }

  // Lien direct (?v=…&s=…) : recherche lancée dès l'ouverture.
  useEffect(() => {
    if (autoRun.current && input) {
      autoRun.current = false;
      run();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- une seule fois, après lecture du lien
  }, [input]);

  const tabs = [
    { key: 'magh', label: 'المغربي · Maghrébi' },
    { key: 'mash', label: 'حساب الجمل · Mashreqi' },
    ...systems.map((x) => ({ key: x.id, label: x.name })),
  ];

  const verseOf = (v: number) => index!.verses[v];
  const segMarks = (v: number, from: number, to: number) => {
    const verse = verseOf(v);
    const marks = new Set<number>();
    for (let i = verse.wordTokens[from]; i <= verse.wordTokens[to]; i++) marks.add(i);
    return marks;
  };

  return (
    <div className="container abajad-page">
      <Link href="/abajad" className="back-btn"><ArrowLeft size={18} aria-hidden="true" /> Retour</Link>
      <header className="abajad-header">
        <p className="abajad-eyebrow">Abajad</p>
        <h1 className="abajad-title">Chercher un PM dans le Coran</h1>
        <p className="abajad-intro">Mots, tronçons complets de verset, versets et sourates entières dont la valeur est égale au nombre saisi.</p>
      </header>

      <form
        className="glass-panel abajad-panel"
        onSubmit={(e) => { e.preventDefault(); run(); }}
      >
        <div className="abajad-switch" role="radiogroup" aria-label="Système de valeurs">
          {tabs.map((t) => (
            <button
              key={t.key}
              type="button"
              role="radio"
              aria-checked={system === t.key}
              className={'abajad-switch-btn' + (system === t.key ? ' is-active' : '')}
              onClick={() => setSystem(t.key)}
            >
              <bdi>{t.label}</bdi>
            </button>
          ))}
        </div>
        <div className="qsr-row">
          <label className="abajad-field qsr-field">
            <span lang="ar">العدد · Nombre (PM)</span>
            <input
              className="abajad-editor-name"
              inputMode="numeric"
              pattern="[0-9]*"
              value={input}
              onChange={(e) => setInput(e.target.value.replace(/[^0-9]/g, ''))}
              placeholder="ex. 644"
            />
          </label>
          <button type="submit" className="abajad-primary qsr-go" disabled={!input || state === 'loading'}>
            <Search size={17} aria-hidden="true" /> Rechercher
          </button>
        </div>
        <label className="abajad-check">
          <input type="checkbox" checked={withBasmala} onChange={(e) => setWithBasmala(e.target.checked)} />
          Inclure la Basmala en tête des sourates
        </label>
      </form>

      {state === 'loading' && <p className="abajad-muted" role="status">Chargement du Coran…</p>}
      {state === 'error' && (
        <p className="abajad-error" role="alert">
          Coran indisponible (connexion ?).{' '}
          <button type="button" className="abajad-link" onClick={run}>Réessayer</button>
        </p>
      )}

      {result && query && index && (
        <div className="qsr-results" aria-live="polite">
          <p className="qsr-summary" data-testid="qsr-summary">
            {fmt(query.value)} : {fmt(result.wordHits)} mot{result.wordHits > 1 ? 's' : ''} ·{' '}
            {fmt(result.segments.length)} tronçon{result.segments.length > 1 ? 's' : ''} complet{result.segments.length > 1 ? 's' : ''} ·{' '}
            {fmt(result.openSegments.length)} début{result.openSegments.length > 1 ? 's' : ''} de phrase ·{' '}
            {fmt(result.verses.length)} verset{result.verses.length > 1 ? 's' : ''} ·{' '}
            {fmt(result.surahs.length)} sourate{result.surahs.length > 1 ? 's' : ''}
          </p>

          {result.surahs.length > 0 && (
            <section className="qsr-section" aria-label="Sourates entières">
              <h2 className="qsr-title">Sourates entières <span className="qsr-count">{fmt(result.surahs.length)}</span></h2>
              <ul className="qsr-chips">
                {result.surahs.map((s) => (
                  <li key={s.number}><span lang="ar">{s.name}</span> · {s.number}</li>
                ))}
              </ul>
            </section>
          )}

          <Section title="Mots" count={result.words.length} shown={shown.words} onMore={() => setShown((x) => ({ ...x, words: x.words + PAGE }))}>
            {result.wordForms.length > 0 && (
              <ul className="qsr-chips" aria-label="Formes trouvées">
                {result.wordForms.map((f) => (
                  <li key={f.form}><span lang="ar">{f.form}</span>{f.count > 1 ? ` × ${f.count}` : ''}</li>
                ))}
              </ul>
            )}
            <ol className="qsr-list" data-testid="qsr-words">
              {result.words.slice(0, shown.words).map((w) => {
                const verse = verseOf(w.v);
                return <VerseCard key={w.v} kind="mot" verse={verse} marks={new Set(w.idx.map((k) => verse.wordTokens[k]))} />;
              })}
            </ol>
          </Section>

          <Section title="Versets entiers" count={result.verses.length} shown={shown.verses} onMore={() => setShown((x) => ({ ...x, verses: x.verses + PAGE }))}>
            <ol className="qsr-list" data-testid="qsr-verses">
              {result.verses.slice(0, shown.verses).map((v) => {
                const verse = verseOf(v);
                return <VerseCard key={v} kind="verset" verse={verse} marks={new Set(verse.tokens.map((_, i) => i))} />;
              })}
            </ol>
          </Section>

          <Section title="Tronçons complets" count={result.segments.length} shown={shown.segments} onMore={() => setShown((x) => ({ ...x, segments: x.segments + PAGE }))}
            hint={<>Commencent au début du verset, après un signe de pause (<span lang="ar" dir="rtl" className="qsr-waqf">ـۖ ـۗ ـۚ ـۛ ـۘ</span>) ou sur la liaison <span lang="ar" dir="rtl" className="qsr-waqf">وَ</span> (et), et s’arrêtent sur la pause suivante, juste avant le prochain <span lang="ar" dir="rtl" className="qsr-waqf">وَ</span> ou à la fin du verset.</>}>
            <ol className="qsr-list" data-testid="qsr-segments">
              {result.segments.slice(0, shown.segments).map((s) => (
                <VerseCard key={`${s.v}-${s.from}-${s.to}`} kind="tronçon" verse={verseOf(s.v)} marks={segMarks(s.v, s.from, s.to)} />
              ))}
            </ol>
          </Section>

          <Section title="Débuts de phrase" count={result.openSegments.length} shown={shown.open} onMore={() => setShown((x) => ({ ...x, open: x.open + PAGE }))}
            hint={<>Bien commencés (début du verset, pause ou <span lang="ar" dir="rtl" className="qsr-waqf">وَ</span>), mais arrêtés au milieu de la proposition : la suite est visible dans le verset.</>}>
            <ol className="qsr-list" data-testid="qsr-open-segments">
              {result.openSegments.slice(0, shown.open).map((s) => (
                <VerseCard key={`${s.v}-${s.from}-${s.to}`} kind="tronçon" verse={verseOf(s.v)} marks={segMarks(s.v, s.from, s.to)} />
              ))}
            </ol>
          </Section>
        </div>
      )}
    </div>
  );
}
