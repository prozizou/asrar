'use client';
// « Le Coran en chiffres » (module Abajad, forfait 1 An — PREMIUM_LEVEL) :
// pour chaque sourate, versets, mots, lettres et valeurs abjad (Mashreqi,
// Maghrébi, systèmes personnels), et le total du Coran entier. Calcul local
// (lib/quranStats.js) sur le texte Uthmani de lib/quranUthmani.js.
import '../abajad.css';
import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { ArrowLeft } from 'lucide-react';
import { useAccess } from '@/components/AccessProvider';
import { PREMIUM_LEVEL } from '@/lib/access';
import { loadQuranUthmani } from '@/lib/quranUthmani';
import { loadSystems } from '@/lib/abajadSystems';
import { quranStats } from '@/lib/quranStats';

type Surah = { number: number; name: string; englishName: string; ayahs: { numberInSurah: number; text: string }[] };
type System = { id: string; name: string; values: Record<string, number> };
type Row = {
  number: number; name: string; englishName: string; ayahCount: number; wordCount: number;
  letterCount: number; mash: number; magh: number; custom: number[];
};

const fmt = (n: number) => n.toLocaleString('fr-FR');
const plain = (s: string) => String(s || '').replace(/[\u064B-\u065F\u0670\u06D6-\u06ED]/g, '').replace(/ٱ/g, 'ا');

function StatGrid({ row, systems }: { row: Row; systems: System[] }) {
  return (
    <dl className="qs-grid">
      <div><dt lang="ar">عدد الآيات</dt><dd>{fmt(row.ayahCount)}</dd><dd className="qs-fr">versets</dd></div>
      <div><dt lang="ar">عدد الكلمات</dt><dd>{fmt(row.wordCount)}</dd><dd className="qs-fr">mots</dd></div>
      <div><dt lang="ar">عدد الحروف</dt><dd>{fmt(row.letterCount)}</dd><dd className="qs-fr">lettres</dd></div>
      <div className="qs-value"><dt lang="ar">حساب الجمل التقليدي</dt><dd>{fmt(row.mash)}</dd><dd className="qs-fr">Mashreqi</dd></div>
      <div className="qs-value"><dt lang="ar">المغربي</dt><dd>{fmt(row.magh)}</dd><dd className="qs-fr">Maghrébi</dd></div>
      {systems.map((sys, i) => (
        <div className="qs-value" key={sys.id}><dt dir="auto">{sys.name}</dt><dd>{fmt(row.custom[i])}</dd><dd className="qs-fr">personnel</dd></div>
      ))}
    </dl>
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

  const q = query.trim().toLowerCase();
  const visible = !stats ? [] : !q ? stats.rows : stats.rows.filter((r) =>
    String(r.number) === q || r.englishName.toLowerCase().includes(q) || plain(r.name).includes(plain(query.trim())));

  return (
    <div className="container abajad-page">
      <Link href="/abajad" className="back-btn"><ArrowLeft size={18} aria-hidden="true" /> Retour</Link>
      <header className="abajad-header">
        <p className="abajad-eyebrow">Abajad</p>
        <h1 className="abajad-title">Le Coran en chiffres</h1>
        <p className="abajad-intro">Versets, mots, lettres et valeurs abjad de chaque sourate et du Coran entier.</p>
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

      {stats && (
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
              <li key={row.number} className="qs-surah" data-testid="qs-surah">
                <h2 className="qs-title">
                  <span className="qs-number">{row.number}</span>
                  <span lang="ar" dir="rtl">{row.name}</span>
                  <span className="qs-en">{row.englishName}</span>
                </h2>
                <StatGrid row={row} systems={systems} />
              </li>
            ))}
          </ol>
          {!visible.length && <p className="abajad-muted">Aucune sourate ne correspond.</p>}
          <p className="abajad-note">
            Texte Uthmani (même source qu’Al Qalam). Seules les lettres écrites comptent ; les chiffres peuvent différer
            légèrement d’autres applications selon l’édition du texte utilisée.
          </p>
        </>
      )}
    </div>
  );
}
