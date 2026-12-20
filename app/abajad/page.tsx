'use client';
// Module « Abajad » (Sciences traditionnelles, forfait 1 An — PREMIUM_LEVEL) :
// valeur abjad d'un texte arabe quelconque, d'un verset ou d'une sourate
// entière, dans les deux systèmes — حساب الجمل التقليدي (Mashreqi) et
// المغربي (Maghrébi). Le calcul est local (lib/abjad.js : abajadTextStats) ;
// le texte coranique vient de lib/quranUthmani.js (même source qu'Al-Qalam).
// L'accès est vérifié au premier calcul (ensureAccess) ; ensuite les
// résultats suivent la saisie en direct.
import './abajad.css';
import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, BarChart3, BookOpen, Search, Eraser, Pencil, Plus } from 'lucide-react';
import { useAccess } from '@/components/AccessProvider';
import { PREMIUM_LEVEL } from '@/lib/access';
import { abajadTextStats, divisorPairs, formatFactorization, stripLeadingBasmala } from '@/lib/abjad';
import { loadQuranUthmani } from '@/lib/quranUthmani';
import { deleteSystem, loadSystems, MAX_SYSTEMS, newSystemId, saveSystem, systemTotal, valuesFrom } from '@/lib/abajadSystems';
import SystemEditor, { type AbajadSystem } from './SystemEditor';

type Ayah = { numberInSurah: number; text: string };
type Surah = { number: number; name: string; englishName: string; ayahs: Ayah[] };
type LetterRow = { letter: string; count: number; mash: number; magh: number; mashTotal: number; maghTotal: number };
type Stats = { mash: number; magh: number; letterCount: number; wordCount: number; letters: LetterRow[] };

const fmt = (n: number) => n.toLocaleString('fr-FR');
const clean = (s: string) => String(s || '').replace(/\uFEFF/g, '');

export default function AbajadPage() {
  const { ensureAccess } = useAccess() as unknown as { ensureAccess: (minLevel?: number) => Promise<boolean> };

  const [text, setText] = useState('');
  const [unlocked, setUnlocked] = useState(false);
  const [showDetail, setShowDetail] = useState(false);
  const [showPairs, setShowPairs] = useState(false);
  // Le poids mystique (PM) de l'app se compte en Maghrébi (calculatePoidsMystique).
  // 'magh' | 'mash' | id d'un système personnel.
  const [pairsSystem, setPairsSystem] = useState<string>('magh');

  // Systèmes de valeurs personnels (lib/abajadSystems.js, gardés sur l'appareil).
  const [systems, setSystems] = useState<AbajadSystem[]>([]);
  const [editing, setEditing] = useState<{ system: AbajadSystem; isNew: boolean } | null>(null);
  useEffect(() => {
    setSystems(loadSystems() as AbajadSystem[]);
  }, []);

  const [surahs, setSurahs] = useState<Surah[] | null>(null);
  const [quranState, setQuranState] = useState<'idle' | 'loading' | 'error'>('idle');
  const [surahNo, setSurahNo] = useState(1);
  const [ayahNo, setAyahNo] = useState(0); // 0 = sourate entière
  const [withBasmala, setWithBasmala] = useState(false);

  const stats = useMemo(() => abajadTextStats(text) as Stats, [text]);

  async function openQuran() {
    if (surahs || quranState === 'loading') return;
    setQuranState('loading');
    const data = (await loadQuranUthmani()) as Surah[] | null;
    if (data) {
      setSurahs(data);
      setQuranState('idle');
    } else {
      setQuranState('error');
    }
  }

  const surah = surahs?.find((s) => s.number === surahNo) || null;
  // La Basmala ne précède le texte que dans les sourates 2 à 114 sauf la 9,
  // en tête du verset 1 (dans la Fatiha elle est le verset 1 lui-même).
  const basmalaOptional = surahNo !== 1 && surahNo !== 9 && ayahNo <= 1;

  function insertQuranText() {
    if (!surah) return;
    const ayahs = ayahNo ? surah.ayahs.filter((a) => a.numberInSurah === ayahNo) : surah.ayahs;
    const parts = ayahs.map((a) => {
      const t = clean(a.text);
      return a.numberInSurah === 1 && basmalaOptional && !withBasmala ? stripLeadingBasmala(t) : t;
    });
    setText(parts.join(' '));
  }

  async function calculate() {
    if (unlocked) return;
    const ok = await ensureAccess(PREMIUM_LEVEL);
    if (ok) setUnlocked(true);
  }

  const hasText = stats.letterCount > 0;
  const customTotals = useMemo(
    () => systems.map((sys) => ({ ...sys, total: systemTotal(text, sys.values) as number })),
    [systems, text],
  );
  const totalsForPairs: { key: string; label: string; value: number }[] = [
    { key: 'magh', label: 'Maghrébi', value: stats.magh },
    { key: 'mash', label: 'Mashreqi', value: stats.mash },
    ...customTotals.map((c) => ({ key: c.id, label: c.name, value: c.total })),
  ];
  const pmTotal = (totalsForPairs.find((t) => t.key === pairsSystem) || totalsForPairs[0]).value;

  function newSystem() {
    setEditing({ system: { id: newSystemId(), name: '', values: valuesFrom('maghrebi') }, isNew: true });
  }
  function onSaveSystem(sys: AbajadSystem) {
    setSystems(saveSystem(sys) as AbajadSystem[]);
    setEditing(null);
  }
  function onDeleteSystem(id: string) {
    setSystems(deleteSystem(id) as AbajadSystem[]);
    if (pairsSystem === id) setPairsSystem('magh');
    setEditing(null);
  }
  const pairs = useMemo(() => (showPairs ? (divisorPairs(pmTotal) as [number, number][]) : []), [showPairs, pmTotal]);

  return (
    <div className="container abajad-page">
      <Link href="/menu" className="back-btn"><ArrowLeft size={18} aria-hidden="true" /> Retour</Link>
      <header className="abajad-header">
        <p className="abajad-eyebrow">Sciences traditionnelles</p>
        <h1 className="abajad-title">Abajad</h1>
        <p className="abajad-intro">Valeur abjad d’un verset, d’une sourate ou de n’importe quel texte arabe.</p>
        <div className="abajad-header-links">
          <Link href="/abajad/coran" className="abajad-header-link"><BarChart3 size={17} aria-hidden="true" /> Le Coran en chiffres</Link>
          <Link href="/abajad/recherche" className="abajad-header-link"><Search size={17} aria-hidden="true" /> Chercher un PM dans le Coran</Link>
        </div>
      </header>

      <section className="glass-panel abajad-panel">
        <details className="abajad-quran" onToggle={(e) => { if ((e.target as HTMLDetailsElement).open) openQuran(); }}>
          <summary><BookOpen size={16} aria-hidden="true" /> Charger un verset ou une sourate</summary>
          {quranState === 'loading' && <p className="abajad-muted">Chargement du Coran…</p>}
          {quranState === 'error' && (
            <p className="abajad-error" role="alert">
              Coran indisponible (connexion ?).{' '}
              <button type="button" className="abajad-link" onClick={() => { setQuranState('idle'); openQuran(); }}>Réessayer</button>
            </p>
          )}
          {surahs && (
            <div className="abajad-quran-fields">
              <label className="abajad-field">
                <span>Sourate</span>
                <select value={surahNo} onChange={(e) => { setSurahNo(Number(e.target.value)); setAyahNo(0); }}>
                  {surahs.map((s) => (
                    <option key={s.number} value={s.number}>{s.number}. {s.englishName} — {s.name}</option>
                  ))}
                </select>
              </label>
              <label className="abajad-field">
                <span>Verset</span>
                <select value={ayahNo} onChange={(e) => setAyahNo(Number(e.target.value))}>
                  <option value={0}>Sourate entière</option>
                  {surah?.ayahs.map((a) => (
                    <option key={a.numberInSurah} value={a.numberInSurah}>Verset {a.numberInSurah}</option>
                  ))}
                </select>
              </label>
              {basmalaOptional && (
                <label className="abajad-check">
                  <input type="checkbox" checked={withBasmala} onChange={(e) => setWithBasmala(e.target.checked)} />
                  Inclure la Basmala
                </label>
              )}
              <button type="button" className="abajad-secondary" onClick={insertQuranText}>Mettre le texte dans la saisie</button>
            </div>
          )}
        </details>

        <label className="abajad-field abajad-text-field">
          <span>نص البحث · Texte arabe</span>
          <textarea
            dir="rtl"
            lang="ar"
            rows={5}
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="بسم الله الرحمن الرحيم"
          />
        </label>
        <div className="abajad-actions">
          {!unlocked && (
            <button type="button" className="abajad-primary" onClick={calculate}>Calculer</button>
          )}
          {text && (
            <button type="button" className="abajad-secondary abajad-clear" onClick={() => setText('')}>
              <Eraser size={16} aria-hidden="true" /> Effacer
            </button>
          )}
        </div>
      </section>

      {unlocked && (
        <section className="abajad-results" aria-live="polite" aria-label="Résultats">
          <div className="abajad-cards">
            <div className="abajad-card">
              <p className="abajad-card-ar" lang="ar" dir="rtl">حساب الجمل التقليدي</p>
              <p className="abajad-card-fr">Mashreqi (traditionnel)</p>
              <p className="abajad-value" data-testid="abajad-mash">{fmt(stats.mash)}</p>
            </div>
            <div className="abajad-card">
              <p className="abajad-card-ar" lang="ar" dir="rtl">المغربي</p>
              <p className="abajad-card-fr">Maghrébi</p>
              <p className="abajad-value" data-testid="abajad-magh">{fmt(stats.magh)}</p>
            </div>
            {customTotals.map((c) => (
              <div className="abajad-card abajad-card-custom" key={c.id}>
                <p className="abajad-card-ar" dir="auto">{c.name}</p>
                <p className="abajad-card-fr">Système personnel</p>
                <p className="abajad-value" data-testid="abajad-custom">{fmt(c.total)}</p>
                <button
                  type="button"
                  className="abajad-card-edit"
                  aria-label={`Modifier le système ${c.name}`}
                  onClick={() => setEditing({ system: c, isNew: false })}
                >
                  <Pencil size={15} aria-hidden="true" />
                </button>
              </div>
            ))}
          </div>
          {systems.length < MAX_SYSTEMS && (
            <button type="button" className="abajad-secondary abajad-add-system" onClick={newSystem}>
              <Plus size={16} aria-hidden="true" /> Ajouter mon système de valeurs
            </button>
          )}
          {stats.magh > 0 && (
            <Link className="abajad-header-link abajad-find-link" href={`/abajad/recherche?v=${stats.magh}&s=magh`}>
              <Search size={16} aria-hidden="true" /> Chercher {fmt(stats.magh)} (Maghrébi) dans le Coran
            </Link>
          )}
          <p className="abajad-muted abajad-counts">
            {hasText
              ? `${fmt(stats.letterCount)} lettre${stats.letterCount > 1 ? 's' : ''} · ${fmt(stats.wordCount)} mot${stats.wordCount > 1 ? 's' : ''}`
              : 'Saisissez ou chargez un texte arabe.'}
          </p>

          {hasText && (
            <div className="glass-panel abajad-detail abajad-pairs">
              <button type="button" className="abajad-link" aria-expanded={showPairs} onClick={() => setShowPairs((v) => !v)}>
                {showPairs ? 'Masquer la décomposition du total' : 'Décomposer le total'}
              </button>
              {showPairs && (
                <>
                  <div className="abajad-switch" role="radiogroup" aria-label="Total à décomposer">
                    {totalsForPairs.map(({ key, label, value }) => (
                      <button
                        key={key}
                        type="button"
                        role="radio"
                        aria-checked={pairsSystem === key}
                        className={'abajad-switch-btn' + (pairsSystem === key ? ' is-active' : '')}
                        onClick={() => setPairsSystem(key)}
                      >
                        <bdi>{label}</bdi> · {fmt(value)}
                      </button>
                    ))}
                  </div>
                  <p className="abajad-factor" data-testid="abajad-factor">
                    {fmt(pmTotal)} = {formatFactorization(pmTotal)}
                  </p>
                  {pairs.length ? (
                    <ul className="abajad-pair-list" aria-label={`Décomposition de ${fmt(pmTotal)}`}>
                      {pairs.map(([a, b]) => (
                        <li key={a} className="abajad-pair">
                          <span>{fmt(a)}</span><span className="abajad-times" aria-label="fois">×</span><span>{fmt(b)}</span>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="abajad-muted">
                      {pmTotal > 3 ? 'Nombre premier : aucune décomposition.' : 'Total trop petit pour être décomposé.'}
                    </p>
                  )}
                </>
              )}
            </div>
          )}

          {hasText && (
            <div className="glass-panel abajad-detail">
              <button type="button" className="abajad-link" aria-expanded={showDetail} onClick={() => setShowDetail((v) => !v)}>
                {showDetail ? 'Masquer le détail par lettre' : 'Voir le détail par lettre'}
              </button>
              {showDetail && (
                <div className="abajad-table-wrap">
                  <table className="abajad-table">
                    <thead>
                      <tr><th>Lettre</th><th>Nombre</th><th>Mashreqi</th><th>Maghrébi</th></tr>
                    </thead>
                    <tbody>
                      {stats.letters.map((l) => (
                        <tr key={l.letter}>
                          <td className="abajad-letter" lang="ar">{l.letter}</td>
                          <td>{fmt(l.count)}</td>
                          <td>{l.count > 1 ? `${fmt(l.mash)} × ${fmt(l.count)} = ${fmt(l.mashTotal)}` : fmt(l.mash)}</td>
                          <td>{l.count > 1 ? `${fmt(l.magh)} × ${fmt(l.count)} = ${fmt(l.maghTotal)}` : fmt(l.magh)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
          <p className="abajad-note">
            Seules les lettres écrites comptent : voyelles, signes de récitation, alif suscrit, chiffres et ponctuation sont ignorés ;
            <bdi lang="ar">ٱ</bdi> compte comme <bdi lang="ar">ا</bdi>, <bdi lang="ar">ة</bdi> comme <bdi lang="ar">ه</bdi>,{' '}
            <bdi lang="ar">ى</bdi> et <bdi lang="ar">ئ</bdi> comme <bdi lang="ar">ي</bdi>, <bdi lang="ar">ؤ</bdi> comme <bdi lang="ar">و</bdi>{' '}
            dans les deux systèmes intégrés ; vos propres systèmes leur donnent la valeur que vous avez choisie.
          </p>
        </section>
      )}

      {editing && (
        <SystemEditor
          system={editing.system}
          isNew={editing.isNew}
          onSave={onSaveSystem}
          onDelete={onDeleteSystem}
          onClose={() => setEditing(null)}
        />
      )}
    </div>
  );
}
