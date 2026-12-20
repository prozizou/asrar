'use client';
// « Le Coran en chiffres » (module Abajad, forfait 1 An — PREMIUM_LEVEL) :
// pour chaque sourate, versets, mots, lettres et valeurs abjad (Mashreqi,
// Maghrébi, systèmes personnels), et le total du Coran entier. Calcul local
// (lib/quranStats.js) sur le texte Uthmani de lib/quranUthmani.js.
// Un appui sur une sourate ouvre son détail verset par verset (rang dans le
// Coran, mots, lettres, valeurs) ; le retour (bouton ou Android) referme.
// Les multiples de 19 (lettres de la Basmala) ressortent en rouge.
import '../abajad.css';
import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, ChevronLeft, Search } from 'lucide-react';
import { useAccess } from '@/components/AccessProvider';
import { PREMIUM_LEVEL } from '@/lib/access';
import { loadQuranUthmani } from '@/lib/quranUthmani';
import { loadSystems } from '@/lib/abajadSystems';
import { ayahStats, isMultipleOf19, quranStats } from '@/lib/quranStats';
import { useHistoryClose } from '@/components/useHistoryClose';

type Surah = { number: number; name: string; englishName: string; ayahs: { number?: number; numberInSurah: number; text: string }[] };
type System = { id: string; name: string; values: Record<string, number> };
type Row = {
  number: number; name: string; englishName: string; ayahCount: number; wordCount: number;
  letterCount: number; mash: number; magh: number; custom: number[];
};

type AyahRow = {
  numberInSurah: number; globalNumber: number; text: string; wordCount: number;
  letterCount: number; mash: number; magh: number; custom: number[];
};

const fmt = (n: number) => n.toLocaleString('fr-FR');

function Num({ n }: { n: number }) {
  return isMultipleOf19(n)
    ? <span className="qs-19" title="Multiple de 19">{fmt(n)}<span className="sr-only"> (multiple de 19)</span></span>
    : <>{fmt(n)}</>;
}
const plain = (s: string) => String(s || '').replace(/[\u064B-\u065F\u0670\u06D6-\u06ED]/g, '').replace(/ٱ/g, 'ا');

type Cell = { ar: string; fr: string; n: number; value?: boolean; auto?: boolean; key: string };

function Cells({ cells }: { cells: Cell[] }) {
  return (
    <dl className="qs-grid">
      {cells.map((c) => (
        <div key={c.key} className={c.value ? 'qs-value' : undefined}>
          <dt lang={c.auto ? undefined : 'ar'} dir={c.auto ? 'auto' : undefined}>{c.ar}</dt>
          <dd><Num n={c.n} /></dd>
          <dd className="qs-fr">{c.fr}</dd>
        </div>
      ))}
    </dl>
  );
}

function valueCells(row: { mash: number; magh: number; custom: number[] }, systems: System[]): Cell[] {
  return [
    { key: 'mash', ar: 'حساب الجمل التقليدي', fr: 'Mashreqi', n: row.mash, value: true },
    { key: 'magh', ar: 'المغربي', fr: 'Maghrébi', n: row.magh, value: true },
    ...systems.map((sys, i) => ({ key: sys.id, ar: sys.name, fr: 'personnel', n: row.custom[i], value: true, auto: true })),
  ];
}

function StatGrid({ row, systems }: { row: Row; systems: System[] }) {
  return (
    <Cells cells={[
      { key: 'ayahs', ar: 'عدد الآيات', fr: 'versets', n: row.ayahCount },
      { key: 'words', ar: 'عدد الكلمات', fr: 'mots', n: row.wordCount },
      { key: 'letters', ar: 'عدد الحروف', fr: 'lettres', n: row.letterCount },
      ...valueCells(row, systems),
    ]} />
  );
}

function AyahGrid({ row, systems }: { row: AyahRow; systems: System[] }) {
  return (
    <Cells cells={[
      { key: 'rank', ar: 'الترتيب في القرآن', fr: 'rang dans le Coran', n: row.globalNumber },
      { key: 'words', ar: 'عدد الكلمات', fr: 'mots', n: row.wordCount },
      { key: 'letters', ar: 'عدد الحروف', fr: 'lettres', n: row.letterCount },
      ...valueCells(row, systems),
    ]} />
  );
}

export default function QuranStatsPage() {
  const { ensureAccess } = useAccess() as unknown as { ensureAccess: (minLevel?: number) => Promise<boolean> };
  const [access, setAccess] = useState<'pending' | 'ok' | 'denied'>('pending');
  const [surahs, setSurahs] = useState<Surah[] | null>(null);
  const [loadState, setLoadState] = useState<'idle' | 'loading' | 'error'>('idle');
  const [withBasmala, setWithBasmala] = useState(false);
  const [query, setQuery] = useState('');
  const [systems, setSystems] = useState<System[]>([]);
  const [openNo, setOpenNo] = useState<number | null>(null);
  const closeSurah = useHistoryClose(openNo !== null, () => setOpenNo(null));

  function openSurah(n: number) {
    setOpenNo(n);
    window.scrollTo(0, 0);
  }

  async function unlock() {
    const ok = await ensureAccess(PREMIUM_LEVEL);
    setAccess(ok ? 'ok' : 'denied');
  }

  async function load() {
    setLoadState('loading');
    const data = (await loadQuranUthmani()) as Surah[] | null;
    if (data) {
      setSurahs(data);
      setLoadState('idle');
    } else {
      setLoadState('error');
    }
  }

  useEffect(() => {
    setSystems(loadSystems() as System[]);
    unlock();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- vérification d'accès une seule fois, à l'ouverture
  }, []);

  useEffect(() => {
    if (access === 'ok' && !surahs && loadState === 'idle') load();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- chargement unique après l'accès
  }, [access]);

  const stats = useMemo(
    () => (surahs ? (quranStats(surahs, { withBasmala, systems }) as { rows: Row[]; total: Row }) : null),
    [surahs, withBasmala, systems],
  );

  const openRows = useMemo(() => {
    if (!surahs || openNo === null) return null;
    const index = surahs.findIndex((x) => x.number === openNo);
    if (index < 0) return null;
    const firstGlobal = 1 + surahs.slice(0, index).reduce((n, x) => n + x.ayahs.length, 0);
    return ayahStats(surahs[index], { withBasmala, systems, firstGlobal }) as AyahRow[];
  }, [surahs, openNo, withBasmala, systems]);
  const openRow = stats && openNo !== null ? stats.rows.find((r) => r.number === openNo) : null;

  const q = query.trim().toLowerCase();
  const visible = !stats ? [] : !q ? stats.rows : stats.rows.filter((r) =>
    String(r.number) === q || r.englishName.toLowerCase().includes(q) || plain(r.name).includes(plain(query.trim())));

  return (
    <div className="container abajad-page">
      {openRow ? (
        <button type="button" className="back-btn" onClick={closeSurah}><ArrowLeft size={18} aria-hidden="true" /> Retour aux sourates</button>
      ) : (
        <Link href="/abajad" className="back-btn"><ArrowLeft size={18} aria-hidden="true" /> Retour</Link>
      )}
      <header className="abajad-header">
        <p className="abajad-eyebrow">{openRow ? 'Le Coran en chiffres' : 'Abajad'}</p>
        {openRow ? (
          <h1 className="abajad-title qs-surah-title">
            <span className="qs-number">{openRow.number}</span>
            <span lang="ar" dir="rtl">{openRow.name}</span>
            <span className="qs-en">{openRow.englishName}</span>
          </h1>
        ) : (
          <h1 className="abajad-title">Le Coran en chiffres</h1>
        )}
        <p className="abajad-intro">
          {openRow
            ? 'Chaque verset : rang dans le Coran, mots, lettres et valeurs abjad.'
            : 'Versets, mots, lettres et valeurs abjad de chaque sourate et du Coran entier. Touchez une sourate pour le détail de ses versets.'}
        </p>
        {!openRow && (
          <Link href="/abajad/recherche" className="abajad-header-link"><Search size={17} aria-hidden="true" /> Chercher un PM dans le Coran</Link>
        )}
      </header>

      {access === 'denied' && (
        <div className="glass-panel abajad-panel">
          <p className="abajad-muted">Réservé à la formule 1 an, comme tout le module Abajad.</p>
          <button type="button" className="abajad-primary" onClick={unlock}>Débloquer</button>
        </div>
      )}

      {access === 'ok' && loadState === 'loading' && <p className="abajad-muted" role="status">Chargement et calcul du Coran…</p>}
      {access === 'ok' && loadState === 'error' && (
        <p className="abajad-error" role="alert">
          Coran indisponible (connexion ?).{' '}
          <button type="button" className="abajad-link" onClick={load}>Réessayer</button>
        </p>
      )}

      {stats && openRow && openRows && (
        <>
          <section className="glass-panel qs-total" aria-label="Sourate entière">
            <StatGrid row={openRow} systems={systems} />
          </section>
          <ol className="qs-list" aria-label="Versets">
            {openRows.map((a) => (
              <li key={a.numberInSurah} className="qs-surah" data-testid="qs-ayah">
                <h2 className="qs-title">
                  <span className="qs-number">{a.numberInSurah}</span>
                  <span lang="ar" dir="rtl">الآية رقم {a.numberInSurah}</span>
                </h2>
                <p className="qs-ayah-text" lang="ar" dir="rtl">{a.text}</p>
                <AyahGrid row={a} systems={systems} />
              </li>
            ))}
          </ol>
          <p className="abajad-note"><span className="qs-19">En rouge</span> : multiples de 19, le nombre de lettres de la Basmala.</p>
        </>
      )}

      {stats && !openRow && (
        <>
          <section className="glass-panel qs-total" aria-label="Coran entier">
            <h2 className="qs-title"><span lang="ar">القرآن الكريم</span> · Coran entier</h2>
            <StatGrid row={stats.total} systems={systems} />
          </section>

          <div className="qs-tools">
            <input
              type="search"
              className="abajad-editor-name"
              placeholder="Chercher une sourate (numéro ou nom)"
              aria-label="Chercher une sourate"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            <label className="abajad-check">
              <input type="checkbox" checked={withBasmala} onChange={(e) => setWithBasmala(e.target.checked)} />
              Compter la Basmala en tête des sourates
            </label>
          </div>

          <ol className="qs-list">
            {visible.map((row) => (
              // Toute la carte réagit au toucher ; le bouton du titre la rend accessible
              // au clavier et aux lecteurs d'écran (son clic remonte jusqu'ici).
              <li key={row.number} className="qs-surah qs-clickable" data-testid="qs-surah" onClick={() => openSurah(row.number)}>
                <h2 className="qs-title">
                  <span className="qs-number">{row.number}</span>
                  <button
                    type="button"
                    className="qs-open"
                    aria-label={`Versets de la sourate ${row.number}, ${row.englishName}`}
                  >
                    <span lang="ar" dir="rtl">{row.name}</span>
                    <span className="qs-en">{row.englishName}</span>
                  </button>
                  <ChevronLeft className="qs-chevron" size={18} aria-hidden="true" />
                </h2>
                <StatGrid row={row} systems={systems} />
              </li>
            ))}
          </ol>
          {!visible.length && <p className="abajad-muted">Aucune sourate ne correspond.</p>}
          <p className="abajad-note">
            <span className="qs-19">En rouge</span> : multiples de 19, le nombre de lettres de la Basmala.{' '}
            Texte Uthmani (même source qu’Al Qalam). Seules les lettres écrites comptent ; les chiffres peuvent différer
            légèrement d’autres applications selon l’édition du texte utilisée.
          </p>
        </>
      )}
    </div>
  );
}
