'use client';
import { startDiagnosticTask } from '@/lib/diagnostics';
// Module « Al-Qalam » — port de alqalam/index.html + app.js.
// Outil de calligraphie : saisie arabe, répétition, aperçu coloré live, mode
// Rasm, recherche, intercalation de sourates, cumul de blocs et export Word
// (.docx). La logique vit dans lib/alqalam.js ; ici l'UI React et les effets.
// Les fonctionnalités premium passent par ensureAccess(PREMIUM_LEVEL) : réservées
// au forfait 1 An (45 000 FCFA), comme la Géomancie.
//
// TypeScript (batch 7/7, dernière page de la conversion — cf. tsconfig.json) :
// AccBlock/EditDraft/Progress/Toast/Sourate sont des types locaux pour
// l'état React de cette page. lib/alqalam.js reste en .js (hors scope de ce
// batch) : ses valeurs de retour (preview, contenu Uthmani…) restent typées
// `any` en local plutôt que reproduites en interfaces (forme interne
// complexe, propre à ce module), même principe que les lib/*.js dans les
// batches précédents (#120, #122, #124). useAccess()/Spinner.js suivent le
// même traitement (cast) que dans les batches précédents.
import AccessibleModalUntyped from '@/components/Modal';
import './alqalam.css';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { Repeat, Link as LinkIcon, PenTool, Ungroup, ChevronRight, Printer, ArrowLeft, Copy, Share2, SlidersHorizontal, ChevronDown, FileText, Pencil, Check, X, MoreVertical, Minus, Plus, BookOpen, FileDown, FileType, Search, Circle, RotateCcw, ArrowLeftRight, Save, ArrowUp, ArrowDown, Trash2, ChevronUp } from 'lucide-react';
import { useAccess } from '@/components/AccessProvider';
import { PREMIUM_LEVEL } from '@/lib/access';
import SpinnerUntyped from '@/components/Spinner';
import {
  config,
  formules,
  buildPreview,
  formaterTexteIntercale,
  buildIntercalatedText,
  convertirEnRasm,
  generateDocx,
  generatePdf,
  loadSourates,
  loadVersets,
  htmlToPlainText,
  loadQuranUthmani,
  matchUthmaniSourate,
  countVerses,
  parseRepetitions,
  stepRepetitions,
  plural,
} from '@/lib/alqalam';
import { buildOrnementSource } from '@/lib/alqalamOrnementSource';
import { buildDetachedText, detachedLetters, detachedTotal, splitDetachedParts, DETACHED_ERRORS, MAX_DETACHED_LETTERS, MAX_DETACHED_TOTAL } from '@/lib/alqalamDetachee';
import { detectRoundLetters } from '@/lib/alqalamOrne';
import OrneePhrasePiece, { type OrneePhrasePieceHandle } from './OrneePhrasePiece';
const AccessibleModal = AccessibleModalUntyped as any;


const Spinner = SpinnerUntyped as any;

const ORNE_SCALE_MIN = 50;
const ORNE_SCALE_MAX = 300;

const savePref = (k: string, v: string) => {
  try {
    localStorage.setItem('cali_' + k, v);
  } catch {}
};
const getPref = (k: string): string | null => {
  try {
    return localStorage.getItem('cali_' + k);
  } catch {
    return null;
  }
};

type WritingMode = 'simple' | 'intercalee' | 'rasmique' | 'detachee' | null;

const DETACHED_PREVIEW = 36; // lettres affichées dans l'aperçu avant « Tout afficher »
const DETACHED_PREVIEW_MAX = 1500; // plafond de l'aperçu déplié (textes très longs)
const MODE_ICONS = { simple: Repeat, intercalee: LinkIcon, rasmique: PenTool, detachee: Ungroup } as const;

const MODE_LABELS: Record<Exclude<WritingMode, null>, string> = {
  simple: 'Écriture simple',
  intercalee: 'Écriture intercalée',
  rasmique: 'Écriture rasmique',
  detachee: 'Écriture détachée',
};

interface AccBlock {
  texte: string;
  totalMultiplier: number;
  isRasmMode: boolean;
}

interface EditDraft {
  texte: string;
  totalMultiplier: number | string;
  isRasmMode: boolean;
}

interface ProgressState {
  pct: number;
  text: string;
}

interface ToastState {
  msg: string;
  type: 'info' | 'error';
  id: number;
}

interface Sourate {
  key: string;
  name: string;
}

// Blocs cumulés (« Cumuler ») : sauvegardés à chaque changement pour ne rien
// perdre si l'utilisateur ferme l'onglet/l'app avant de générer le Word.
const ACC_KEY = 'cali_accumulated_blocks';
const loadAccumulated = (): AccBlock[] => {
  try {
    const raw = localStorage.getItem(ACC_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
};
const saveAccumulated = (blocks: AccBlock[]) => {
  try {
    if (blocks.length > 0) localStorage.setItem(ACC_KEY, JSON.stringify(blocks));
    else localStorage.removeItem(ACC_KEY);
  } catch {}
};

export default function AlQalamPage() {
  // useAccess() vient d'AccessProvider.js (.js, hors scope de ce batch) :
  // son contexte est créé via createContext(null), donc TS l'infère `null`
  // sans cast — la vraie forme documentée ici en local.
  const { ensureAccess } = useAccess() as unknown as {
    ensureAccess: (minLevel?: number) => Promise<boolean>;
  };

  // Menu de sélection préalable : quel type d'écriture ? null = pas encore choisi
  // (écran de choix affiché). 'simple' = répétition ; 'intercalee' = intercaler
  // avec les versets d'une sourate ; 'rasmique' = écriture sans points ni voyelles.
  const [writingMode, setWritingMode] = useState<WritingMode>(null);

  const [inputText, setInputText] = useState('');
  const [repCount, setRepCount] = useState('100');
  const [fontSize, setFontSize] = useState(24);

  const [baseText, setBaseText] = useState('');
  const [totalMultiplier, setTotalMultiplier] = useState(0);
  const [intercalatedPhrase, setIntercalatedPhrase] = useState('');
  // Résultat modifiable : le texte COMPLET (toutes les répétitions) s'ouvre
  // dans une zone éditable ; une fois enregistré, il devient le résultat
  // (baseText × 1) — copie, partage, Word, PDF, cumul et ornement utilisent
  // alors le texte modifié. Une nouvelle génération repart de zéro.
  const [editingResult, setEditingResult] = useState(false);
  const [resultDraft, setResultDraft] = useState('');
  const [resultEdited, setResultEdited] = useState(false);
  const [isRasmMode, setIsRasmMode] = useState(false);

  const [accumulatedBlocks, setAccumulatedBlocks] = useState<AccBlock[]>([]);
  const [showAccList, setShowAccList] = useState(false);
  const [editingIndex, setEditingIndex] = useState<number | null>(null);
  const [editDraft, setEditDraft] = useState<EditDraft>({ texte: '', totalMultiplier: 1, isRasmMode: false });
  const [docName, setDocName] = useState('');

  // Panneau « Fichier et outils » : onglet Fichier (copier, modifier,
  // partager, exporter, cumuler, rechercher) ou Outils (ornement, taille).
  const [panelTab, setPanelTab] = useState<'fichier' | 'outils'>('fichier');
  const [showSearch, setShowSearch] = useState(false);
  const [showOrnement, setShowOrnement] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');

  const [sourates, setSourates] = useState<Sourate[]>([]);
  const [souratesContent, setSouratesContent] = useState<Record<string, string>>({});
  const [versets, setVersets] = useState<string[]>([]);
  const [interKey, setInterKey] = useState('');
  // Écriture détachée d'un long texte : partie choisie, et partie écrite
  // (« partie 2 sur 7 » ajouté au nom du fichier exporté).
  const [detachedPart, setDetachedPart] = useState(0);
  // Aperçu des lettres détachées : les premières, ou toutes à la demande.
  const [showAllDetached, setShowAllDetached] = useState(false);
  const [writtenPart, setWrittenPart] = useState<{ part: number; count: number } | null>(null);

  // Version du texte pour l'intercalation : 'simple' (base existante, sans
  // voyelles) ou 'voyelles' (texte Uthmani complet, chargé depuis l'API à la
  // demande — voir chooseTextVersion). quranUthmani = null tant que rien n'a
  // encore été chargé.
  const [textVersion, setTextVersion] = useState<'simple' | 'voyelles'>('simple');
  const [quranUthmani, setQuranUthmani] = useState<any>(null);
  const [uthmaniLoading, setUthmaniLoading] = useState(false);

  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [popupOpen, setPopupOpen] = useState(false);
  const [popupFormat, setPopupFormat] = useState<'docx' | 'pdf' | 'orne'>('docx'); // quel export le popup ouverture/fermeture déclenche
  const [progress, setProgress] = useState<ProgressState | null>(null);
  const [toast, setToast] = useState<ToastState | null>(null);

  // ─── Ornement (outil, disponible dans les trois modes) ───
  // Ancien 4e mode « Écriture ornée » retiré (menu simplifié) : le gonflement
  // de lettres en boucles rejoint les autres outils (Documents / Recherche),
  // appliqué directement au texte DÉJÀ composé dans le mode courant — plus de
  // mot/phrase séparément saisis pour l'occasion.
  const [ornementLetters, setOrnementLetters] = useState<string[]>([]);
  // Passe à true dès le premier clic manuel sur une case à cocher : avant ce
  // point, la sélection se resynchronise automatiquement sur TOUTES les
  // lettres détectées à chaque frappe (l'intention par défaut est de gonfler
  // CHAQUE occurrence ronde, pas d'en choisir une seule) ; après, on respecte
  // le choix de l'utilisateur — ne retirer que les lettres qui ont disparu du
  // texte, jamais réinjecter les autres à sa place.
  const [ornementLettersTouched, setOrnementLettersTouched] = useState(false);
  const [ornementVoeu, setOrnementVoeu] = useState('');
  // Échelle de l'ornement, en % : agrandit ou réduit ENSEMBLE le vœu et les
  // lettres gonflées (boucles, liaisons, texte), sans changer la structure —
  // voir `scale` dans composePhrasePages.
  const [ornementScale, setOrnementScale] = useState(100);
  const changeOrnementScale = (value: number) => {
    const v = Math.max(ORNE_SCALE_MIN, Math.min(ORNE_SCALE_MAX, Math.round(value / 10) * 10));
    setOrnementScale(v);
    savePref('ornementScale', String(v));
  };
  // Poignée de l'ornement : exportPdf() vectorise toutes les pages (même
  // celles pas encore affichées) et les transcrit en PDF vectoriel.
  const ornementSvgRef = useRef<OrneePhrasePieceHandle | null>(null);
  // Ouverture/fermeture choisies dans le popup du PDF ornement : elles
  // encadrent le texte composé (X) DANS la pièce elle-même, et l'aperçu
  // les montre aussi — ce qui s'affiche est ce qui sera exporté.
  const [ornementFrame, setOrnementFrame] = useState({ ouv: false, ferm: false });
  // Export demandé mais pas encore lancé : on attend que la pièce soit
  // recomposée avec le nouveau cadre avant de convertir ses SVG en PDF.
  const [ornementExportPending, setOrnementExportPending] = useState(false);

  // Reconstitue, en texte brut arabe, tout ce qui a déjà été composé — c'est
  // ce texte que l'ornement analyse pour y détecter les lettres choisies :
  //   • accumulatedBlocks : les blocs déjà « Cumulés » (n'importe quel
  //     mode). block.texte porte parfois le balisage <span> de
  //     l'intercalation (posé par onAddTemp) — htmlToPlainText le retire ;
  //     le Rasm, lui, n'est PAS appliqué au stockage (seul le drapeau
  //     isRasmMode l'est), donc reproduit ici à la reconstruction.
  //   • baseText/totalMultiplier : le brouillon courant (« Écrire », ou le
  //     résultat de « Combiner le texte » en mode intercalé), même sans avoir
  //     cumulé.
  const ornementSource = useMemo(() => showOrnement ? buildOrnementSource([
    ...accumulatedBlocks,
    ...(baseText.trim() && totalMultiplier > 0 ? [{ texte: baseText, totalMultiplier, isRasmMode, plain: true }] : []),
  ], { plainText: htmlToPlainText, rasm: convertirEnRasm }) : { text: '', detectionText: '' },
  [showOrnement, accumulatedBlocks, baseText, totalMultiplier, isRasmMode]);
  const ornementSourceText = ornementSource?.text || '';
  // Segments de la pièce : ouverture et fermeture RESTENT du texte naturel
  // (aucune lettre à gonfler — demandé explicitement, « ils doivent rester
  // naturelle comme je l'ai écrit ») ; seul X (le texte déjà composé par
  // l'utilisateur) reçoit les boucles. Le Rasm suit le premier/dernier
  // bloc, comme pour l'export Word/PDF classique. `ornementPhrase` ne sert
  // plus qu'à l'aria-label (texte à plat, sans distinction de segment).
  const ornementSegments = useMemo(() => {
    if (!ornementSourceText) return [];
    const firstRasm = accumulatedBlocks.length ? accumulatedBlocks[0].isRasmMode : isRasmMode;
    const lastRasm = baseText.trim() && totalMultiplier > 0 ? isRasmMode : !!accumulatedBlocks[accumulatedBlocks.length - 1]?.isRasmMode;
    const withRasm = (t: string, rasm: boolean) => (rasm ? convertirEnRasm(t) : t).trim();
    return [
      ornementFrame.ouv ? { text: withRasm(formules.ouverture, firstRasm), letters: [] } : null,
      { text: ornementSourceText, letters: ornementLetters },
      ornementFrame.ferm ? { text: withRasm(formules.fermeture, lastRasm), letters: [] } : null,
    ].filter((s): s is { text: string; letters: string[] } => !!s);
  }, [ornementSourceText, ornementFrame, ornementLetters, accumulatedBlocks, baseText, totalMultiplier, isRasmMode]);
  const ornementPhrase = useMemo(
    () => ornementSegments.map((s) => s.text).join(' '),
    [ornementSegments]
  );
  const ornementDetected = useMemo(() => detectRoundLetters(ornementSource?.detectionText || ''), [ornementSource]);

  useEffect(() => {
    if (!showOrnement || !ornementSource) return;
    setOrnementLetters((prev) =>
      ornementLettersTouched
        ? prev.filter((l) => ornementDetected.some((d) => d.char === l))
        : ornementDetected.map((d) => d.char)
    );
  }, [showOrnement, ornementSource, ornementDetected, ornementLettersTouched]);

  const toggleOrnementLetter = (char: string) => {
    setOrnementLettersTouched(true);
    setOrnementLetters((prev) => (prev.includes(char) ? prev.filter((l) => l !== char) : [...prev, char]));
  };

  const inputRef = useRef<HTMLTextAreaElement>(null);
  // Menu ⋮ de l'en-tête (changer de mode, outils, réinitialiser).
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const toolsRef = useRef<HTMLDetailsElement>(null);

  // Champ arabe : hauteur ajustée au contenu (2 lignes minimum, puis défile).
  useLayoutEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    el.style.height = 'auto';
    // Écriture détachée : textes souvent longs (sourates), zone plus haute.
    el.style.height = Math.min(el.scrollHeight + 2, writingMode === 'detachee' ? 280 : 220) + 'px';
  }, [inputText, writingMode]);

  useEffect(() => {
    if (!menuOpen) return undefined;
    const close = (e: Event) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) setMenuOpen(false);
    };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setMenuOpen(false); };
    document.addEventListener('mousedown', close);
    document.addEventListener('touchstart', close);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', close);
      document.removeEventListener('touchstart', close);
      document.removeEventListener('keydown', onKey);
    };
  }, [menuOpen]);
  const sugTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const showToast = useCallback((msg: string, type: 'info' | 'error' = 'info', duration = 3000) => {
    setToast({ msg, type, id: Date.now() });
    clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), duration);
  }, []);

  // Préférences + données au montage.
  useEffect(() => {
    const rc = getPref('repCount');
    if (rc !== null) setRepCount(rc);
    const fs = getPref('fontSize');
    if (fs !== null) setFontSize(parseInt(fs, 10) || 24);
    const dn = getPref('docName');
    if (dn !== null) setDocName(dn);
    const os = parseInt(getPref('ornementScale') || '', 10);
    if (os >= ORNE_SCALE_MIN && os <= ORNE_SCALE_MAX) setOrnementScale(os);
    // Le mode Rasm n'est réactivé qu'après vérification d'accès (au clic).

    const savedBlocks = loadAccumulated();
    if (savedBlocks.length > 0) {
      setAccumulatedBlocks(savedBlocks);
      showToast(`${savedBlocks.length} bloc(s) cumulé(s) restauré(s).`, 'info');
    }

    loadSourates().then((s: any) => {
      setSourates(s.list);
      setSouratesContent(s.content);
      if (s.offline) showToast('Mode hors-ligne : sourates chargées depuis le cache', 'info');
    });
    loadVersets().then(setVersets);
  }, [showToast]);

  // Sauvegarde automatique des blocs cumulés à chaque changement (ajout/vidage).
  useEffect(() => {
    saveAccumulated(accumulatedBlocks);
  }, [accumulatedBlocks]);

  const preview = useMemo(
    () => buildPreview({ baseText, totalMultiplier, intercalatedPhrase, isRasmMode, searchTerm }),
    [baseText, totalMultiplier, intercalatedPhrase, isRasmMode, searchTerm]
  );

  // Copier/partager le résultat complet, indépendamment de l’aperçu limité.
  const resultText = () => {
    const raw = htmlToPlainText(formaterTexteIntercale(baseText, intercalatedPhrase));
    const text = isRasmMode ? convertirEnRasm(raw) : raw;
    if ((text.length + 1) * totalMultiplier > 2000000) {
      throw new Error('Ce résultat est trop volumineux pour le presse-papiers. Réduisez les répétitions ou exportez les blocs séparément.');
    }
    return (text + ' ').repeat(totalMultiplier).trim();
  };
  const copyResult = async () => {
    try {
      await navigator.clipboard.writeText(resultText());
      showToast('Résultat complet copié.');
    } catch (error) {
      showToast(error instanceof Error && error.message.includes('volumineux') ? error.message : 'Copie indisponible. Sélectionnez le texte ou utilisez l’export dans Outils.', 'error');
    }
  };
  // ─── Modifier le résultat ───
  // Au-delà de cette taille, une zone de saisie devient inutilisable sur
  // téléphone (et la saisie, lente) : on invite plutôt à réduire.
  const MAX_EDIT_CHARS = 300000;
  const startEditResult = () => {
    try {
      const text = resultText();
      if (text.length > MAX_EDIT_CHARS) {
        showToast('Résultat trop long pour être modifié ici. Réduisez le nombre de répétitions.', 'error');
        return;
      }
      setResultDraft(text);
      setEditingResult(true);
    } catch (error) {
      showToast(error instanceof Error ? error.message : 'Modification impossible.', 'error');
    }
  };
  const saveEditResult = () => {
    const text = resultDraft.replace(/\s+$/, '').replace(/^\s+/, '');
    if (!text) return showToast('Le résultat ne peut pas être vide.', 'error');
    // Le texte affiché est déjà en Rasm si ce mode est actif : le reconvertir
    // ne change rien (convertirEnRasm ne transforme jamais deux fois).
    setBaseText(text);
    setTotalMultiplier(1);
    setIntercalatedPhrase('');
    setEditingResult(false);
    setResultEdited(true);
    showToast('Résultat modifié.', 'info');
  };
  const cancelEditResult = () => setEditingResult(false);

  const shareResult = async () => {
    try {
      const text = resultText();
      if (navigator.share) await navigator.share({ title: 'Écriture spirituelle — ASRAR PRO', text });
      else { await navigator.clipboard.writeText(text); showToast('Partage indisponible : résultat copié.'); }
    } catch (error) {
      if (error instanceof Error && error.name === 'AbortError') return;
      showToast(error instanceof Error && error.message.includes('volumineux') ? error.message : 'Le partage a échoué. Essayez Copier ou l’export dans Outils.', 'error');
    }
  };

  // ─── Suggestions de versets (debounce) ───
  const onInput = (v: string) => {
    setInputText(v);
    clearTimeout(sugTimer.current);
    sugTimer.current = setTimeout(() => {
      const q = v.trim();
      if (q.length < 2) return setSuggestions([]);
      setSuggestions(versets.filter((x) => x.includes(q)).slice(0, 10));
    }, config.DEBOUNCE_DELAY);
  };

  // Ferme la liste de suggestions au clic/toucher en dehors — le seul repli
  // sur onBlur (délai de 150 ms) pouvait la laisser affichée si le blur du
  // textarea ne se déclenchait pas comme attendu (notamment tactile).
  useEffect(() => {
    if (suggestions.length === 0) return undefined;
    const onOutside = (e: Event) => {
      const wrap = inputRef.current && inputRef.current.parentElement;
      if (wrap && !wrap.contains(e.target as Node)) setSuggestions([]);
    };
    document.addEventListener('mousedown', onOutside);
    document.addEventListener('touchstart', onOutside);
    return () => {
      document.removeEventListener('mousedown', onOutside);
      document.removeEventListener('touchstart', onOutside);
    };
  }, [suggestions.length]);

  // ─── Panneau « Fichier et outils ». Fichier : actions libres (copier,
  // modifier, partager) et actions protégées par leur propre contrôle
  // (exports, cumul, recherche). Outils : l'ornement est protégé. ───
  const selectPanelTab = async (tab: 'fichier' | 'outils') => {
    if (tab === 'fichier') { setPanelTab('fichier'); setShowOrnement(false); return; }
    const ok = await ensureAccess(PREMIUM_LEVEL);
    if (!ok) return;
    setPanelTab('outils');
    setShowOrnement(true);
  };
  const toggleSearch = async () => {
    if (showSearch) { setShowSearch(false); setSearchTerm(''); return; }
    const ok = await ensureAccess(PREMIUM_LEVEL);
    if (ok) setShowSearch(true);
  };

  // ─── Menu de sélection du type d'écriture (précède l'outil) ───
  const selectWritingMode = async (mode: Exclude<WritingMode, null>) => {
    const ok = await ensureAccess(PREMIUM_LEVEL);
    if (!ok) return;
    setWritingMode(mode);
    const rasm = mode === 'rasmique';
    setIsRasmMode(rasm);
    savePref('isRasmMode', String(rasm));
  };

  // ─── Ornement : impression (protégé) ───
  // Le bouton propose d'abord ouverture/fermeture (même popup que Word/PDF) ;
  // le choix recompose la pièce, puis l'effet ci-dessous exporte ses pages.
  const onPrintOrnement = async () => {
    const ok = await ensureAccess(PREMIUM_LEVEL);
    if (!ok) return;
    setPopupFormat('orne');
    setPopupOpen(true);
  };

  const triggerOrnementExport = (ouv: boolean, ferm: boolean) => {
    setPopupOpen(false);
    setOrnementFrame({ ouv, ferm });
    setOrnementExportPending(true);
  };

  useEffect(() => {
    if (!ornementExportPending) return;
    // Laisse le navigateur peindre la pièce recomposée (nouveau cadre) avant
    // de lire ses SVG ; relancé si le texte change encore entre-temps.
    const id = window.setTimeout(async () => {
      setOrnementExportPending(false);
      if (!ornementSvgRef.current) return;
      setProgress({ pct: 0, text: 'Préparation du PDF vectoriel…' });
      try {
        await ornementSvgRef.current.exportPdf(docName.trim() || 'ornement', (pct: number, text: string) =>
          setProgress({ pct, text })
        );
      } catch (e) {
        showToast(e instanceof Error ? e.message : 'Export impossible.', 'error');
      } finally {
        setProgress(null);
        setOrnementFrame({ ouv: false, ferm: false });
      }
    }, 60);
    return () => window.clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ornementExportPending, ornementSegments]);

  const changeWritingMode = () => {
    setWritingMode(null);
    setIsRasmMode(false);
    savePref('isRasmMode', 'false');
    setPanelTab('fichier');
    setShowSearch(false);
    setShowOrnement(false);
  };

  // ─── Écrire (protégé) ───
  const onWrite = async () => {
    const ok = await ensureAccess(PREMIUM_LEVEL);
    if (!ok) return;
    let text = inputText.trim();
    const count = parseRepetitions(repCount);
    if (!text) return showToast(writingMode === 'detachee' ? 'Saisissez le texte à détacher.' : 'Saisissez le texte à répéter.', 'error');
    if (count === null) return showToast(repetitionError, 'error');
    // Écriture détachée : chaque lettre écrite isolée autant de fois que sa valeur.
    if (writingMode === 'detachee') {
      const detached = buildDetachedText(text, detachedPart);
      if (detached.error) return showToast(DETACHED_ERRORS[detached.error as keyof typeof DETACHED_ERRORS], 'error');
      text = detached.text as string;
      const count = (detached.parts as unknown[]).length;
      setWrittenPart(count > 1 ? { part: detached.part as number, count } : null);
      if (count > 1) showToast(`Partie ${(detached.part as number) + 1} sur ${count} écrite : exportez-la, puis choisissez la partie suivante.`, 'info', 6000);
    } else {
      setWrittenPart(null);
    }
    setBaseText(text);
    setTotalMultiplier(count);
    setIntercalatedPhrase('');
    setEditingResult(false);
    setResultEdited(false);
  };

  // ─── Intercalation (protégé) ───
  // Bascule vers la version « avec voyelles » : charge le texte Uthmani
  // complet (API, une seule fois — voir loadQuranUthmani) au premier besoin.
  // En cas d'échec (hors-ligne, API injoignable), on revient à « simple ».
  const chooseTextVersion = async (version: 'simple' | 'voyelles') => {
    setTextVersion(version);
    if (version !== 'voyelles' || quranUthmani || uthmaniLoading) return;
    setUthmaniLoading(true);
    const data = await loadQuranUthmani();
    setUthmaniLoading(false);
    if (!data) {
      showToast('Texte avec voyelles indisponible (hors-ligne ou API injoignable). Version simple conservée.', 'error');
      setTextVersion('simple');
      return;
    }
    setQuranUthmani(data);
  };

  // Résout le contenu de la sourate sélectionnée selon la version choisie
  // (sans/avec voyelles) — commun à « Combiner le texte » et « Sourate seule ».
  const resolveSourateContent = (): { content?: string; error?: string } => {
    let content = souratesContent[interKey];
    if (textVersion === 'voyelles') {
      if (!quranUthmani) {
        return { error: 'Chargement du texte avec voyelles en cours, réessayez dans un instant.' };
      }
      const sourateName = sourates.find((s) => s.key === interKey)?.name;
      const matched = matchUthmaniSourate(quranUthmani, sourateName);
      if (!matched) {
        showToast("Version avec voyelles introuvable pour cette sourate, texte simple utilisé.", 'error');
      } else {
        content = matched;
      }
    }
    return { content };
  };

  const onIntercaler = async () => {
    const ok = await ensureAccess(PREMIUM_LEVEL);
    if (!ok) return;
    const phrase = inputText.trim();
    if (!interKey || !phrase) {
      return showToast("Choisissez une sourate et saisissez l'expression dans la zone de texte.", 'error');
    }
    const rep = parseRepetitions(repCount);
    if (rep === null) return showToast(repetitionError, 'error');
    const { content, error } = resolveSourateContent();
    if (error) return showToast(error, 'error');
    const result = buildIntercalatedText(content, phrase, rep);
    setBaseText(result);
    setWrittenPart(null);
    setIntercalatedPhrase(phrase);
    setTotalMultiplier(1);
    setEditingResult(false);
    setResultEdited(false);
    showToast('Texte combiné généré.', 'info');
  };

  // ─── Sourate seule, sans intercalation (protégé) ───
  // Réutilise buildIntercalatedText avec une phrase vide : les marqueurs de
  // verset sont retirés (même nettoyage que l'intercalation) sans rien
  // insérer entre les versets. Le nombre de « répétitions » s'applique alors
  // à la sourate entière (comme en Écriture simple), pas à une phrase.
  const onSourateSeule = async () => {
    const ok = await ensureAccess(PREMIUM_LEVEL);
    if (!ok) return;
    if (!interKey) {
      return showToast('Choisissez une sourate.', 'error');
    }
    const rep = parseRepetitions(repCount);
    if (rep === null) return showToast(repetitionError, 'error');
    const { content, error } = resolveSourateContent();
    if (error) return showToast(error, 'error');
    const result = buildIntercalatedText(content, '', 0);
    setBaseText(result);
    setWrittenPart(null);
    setIntercalatedPhrase('');
    setTotalMultiplier(rep);
    setEditingResult(false);
    setResultEdited(false);
    showToast('Sourate insérée.', 'info');
  };

  // ─── Cumuler (protégé) ───
  const onAddTemp = async () => {
    const ok = await ensureAccess(PREMIUM_LEVEL);
    if (!ok) return;
    if (!baseText || totalMultiplier === 0) {
      return showToast("Générez d'abord un texte avant de l'ajouter.", 'error');
    }
    const block: AccBlock = {
      texte: ' ' + formaterTexteIntercale(baseText, intercalatedPhrase) + ' ',
      totalMultiplier,
      isRasmMode,
    };
    setAccumulatedBlocks([...accumulatedBlocks, block]);
    showToast(`Ajouté ! (${accumulatedBlocks.length + 1} bloc(s) en attente)`, 'info');
  };
  const onClearTemp = () => {
    if (accumulatedBlocks.length === 0) return;
    setEditingIndex(null);
    setAccumulatedBlocks([]);
    showToast('Le document temporaire a été vidé.', 'info');
  };

  // ─── Liste des blocs cumulés : réordonner, modifier, supprimer ───
  const moveBlock = (index: number, dir: number) => {
    setEditingIndex(null);
    setAccumulatedBlocks((prev) => {
      const to = index + dir;
      if (to < 0 || to >= prev.length) return prev;
      const next = [...prev];
      [next[index], next[to]] = [next[to], next[index]];
      return next;
    });
  };

  const removeBlock = (index: number) => {
    setEditingIndex(null);
    setAccumulatedBlocks((prev) => prev.filter((_, i) => i !== index));
    showToast('Bloc supprimé.', 'info');
  };

  const startEdit = (index: number) => {
    const block = accumulatedBlocks[index];
    setEditDraft({
      texte: htmlToPlainText(block.texte).trim(),
      totalMultiplier: block.totalMultiplier,
      isRasmMode: !!block.isRasmMode,
    });
    setEditingIndex(index);
  };

  const cancelEdit = () => setEditingIndex(null);

  const saveEdit = () => {
    const texte = editDraft.texte.trim();
    if (!texte) return showToast('Le texte du bloc ne peut pas être vide.', 'error');
    const rep = Math.max(1, Math.min(parseInt(String(editDraft.totalMultiplier), 10) || 1, config.MAX_TOTAL_REPEAT));
    setAccumulatedBlocks((prev) =>
      prev.map((b, i) =>
        i === editingIndex ? { texte: ' ' + texte + ' ', totalMultiplier: rep, isRasmMode: editDraft.isRasmMode } : b
      )
    );
    setEditingIndex(null);
    showToast('Bloc mis à jour.', 'info');
  };

  // ─── Génération Word / PDF (protégé) ───
  const openExportPopup = async (format: 'docx' | 'pdf') => {
    const ok = await ensureAccess(PREMIUM_LEVEL);
    if (!ok) return;
    if (totalMultiplier === 0 && accumulatedBlocks.length === 0) {
      return showToast('Générez un texte ou cumulez des blocs avant d’exporter.', 'error');
    }
    setPopupFormat(format);
    setPopupOpen(true);
  };
  // Nom du fichier : celui saisi dans Fichier, sinon un nom par défaut.
  const exportName = () => (docName.trim() || 'Ecriture spirituelle') + (writtenPart ? ` - partie ${writtenPart.part + 1} sur ${writtenPart.count}` : '');
  const onDoc = () => openExportPopup('docx');
  const onPdf = () => openExportPopup('pdf');

  const currentBlocks = (): AccBlock[] =>
    accumulatedBlocks.length > 0
      ? accumulatedBlocks
      : [{ texte: formaterTexteIntercale(baseText, intercalatedPhrase), totalMultiplier, isRasmMode }];

  // Refus attendus (document vide, trop volumineux) : message clair pour
  // l'utilisateur, et pas d'« Erreur JavaScript » dans les diagnostics
  // (diagnostic du 30/12/2026 : export PDF en échec au bout de 44 ms).
  const exportRefusal = (e: unknown) => e instanceof Error && ['EXPORT_TOO_LARGE', 'EXPORT_EMPTY'].includes((e as any).code);

  const triggerDocx = async (useOuv: boolean, useFerm: boolean) => {
    setPopupOpen(false);
    setProgress({ pct: 0, text: 'Préparation...' });
    const finishTask = startDiagnosticTask('export-word');
    let taskError: any = null;
    try {
      await generateDocx({
        useOuv,
        useFerm,
        blocks: currentBlocks(),
        docName: exportName(),
        fontPx: fontSize,
        onProgress: (pct: number, text: string) => setProgress({ pct, text }),
      });
      showToast('Document Word généré (compatible WPS Office).', 'info');
    } catch (e) {
      taskError = exportRefusal(e) ? null : e;
      showToast(exportRefusal(e) ? (e as Error).message : 'Échec de la génération Word.', 'error');
    } finally {
      finishTask(taskError);
      setProgress(null);
    }
  };

  const triggerPdf = async (useOuv: boolean, useFerm: boolean) => {
    setPopupOpen(false);
    setProgress({ pct: 0, text: 'Préparation...' });
    const finishTask = startDiagnosticTask('export-pdf');
    let taskError: any = null;
    try {
      await generatePdf({
        useOuv,
        useFerm,
        blocks: currentBlocks(),
        docName: exportName(),
        onProgress: (pct: number, text: string) => setProgress({ pct, text }),
      });
      showToast(
        'Boîte de dialogue d’impression ouverte — choisissez « Enregistrer en PDF », puis activez « En-têtes et pieds de page » dans « Plus de paramètres » pour la numérotation.',
        'info',
        7000
      );
    } catch (e) {
      taskError = exportRefusal(e) ? null : e;
      showToast(exportRefusal(e) ? (e as Error).message : 'Échec de la préparation du PDF.', 'error');
    } finally {
      finishTask(taskError);
      setProgress(null);
    }
  };

  // ─── Valeurs dérivées de l'interface ───
  const repValue = parseRepetitions(repCount);
  const repetitionError = `Nombre de répétitions : entier de 1 à ${config.MAX_TOTAL_REPEAT.toLocaleString('fr-FR')}.`;
  const changeRep = (delta: number) => {
    const v = String(stepRepetitions(repCount, delta));
    setRepCount(v);
    savePref('repCount', v);
  };
  const sourateOptions = useMemo(
    () => sourates.map((s) => ({ ...s, verses: countVerses(souratesContent[s.key]) })),
    [sourates, souratesContent]
  );
  const selectedSourate = sourateOptions.find((s) => s.key === interKey);
  // Écriture détachée : la sourate choisie remplit le champ de texte (sans
  // numéros ni marqueurs de versets), que l'utilisateur peut raccourcir.
  const pickDetachedSourate = (key: string) => {
    setInterKey(key);
    if (!key) return;
    const text = buildIntercalatedText(souratesContent[key], '', 0);
    if (!text) return showToast('Texte de la sourate indisponible.', 'error');
    setInputText(text);
    setSuggestions([]);
  };

  // Aperçu du détail lettre par lettre (écriture détachée).
  const detachedPreview = useMemo(() => {
    if (writingMode !== 'detachee') return null;
    const letters = detachedLetters(inputText);
    return letters.length ? { letters, total: detachedTotal(letters), parts: splitDetachedParts(letters) } : null;
  }, [writingMode, inputText]);
  // Nouveau texte : on repart de la première partie.
  useEffect(() => setDetachedPart(0), [inputText]);
  const detachedShown = showAllDetached ? DETACHED_PREVIEW_MAX : DETACHED_PREVIEW;
  const onGenerate = () => (writingMode === 'intercalee' ? onIntercaler() : onWrite());
  const openTools = (tab?: 'fichier') => {
    setMenuOpen(false);
    if (tab) { setPanelTab('fichier'); setShowOrnement(false); }
    if (toolsRef.current) {
      toolsRef.current.open = true;
      toolsRef.current.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };
  const resetAll = () => {
    setMenuOpen(false);
    setInputText('');
    setBaseText('');
    setWrittenPart(null);
    setTotalMultiplier(0);
    setIntercalatedPhrase('');
    setEditingResult(false);
    setResultEdited(false);
    setSearchTerm('');
  };
  const triggerExport = (useOuv: boolean, useFerm: boolean) =>
    popupFormat === 'orne'
      ? triggerOrnementExport(useOuv, useFerm)
      : popupFormat === 'pdf'
        ? triggerPdf(useOuv, useFerm)
        : triggerDocx(useOuv, useFerm);

  return (
    <div className="alq-page">

      <div className="app-container">
        <header className="alq-appbar">
          <Link href="/menu" className="alq-icon-btn" aria-label="Retour à l’accueil"><ArrowLeft size={22} aria-hidden="true" /></Link>
          <h1>Écriture spirituelle</h1>
          {writingMode !== null && (
            <div className="alq-menu" ref={menuRef}>
              <button type="button" className="alq-icon-btn" aria-label="Plus d’options" aria-haspopup="menu" aria-expanded={menuOpen} onClick={() => setMenuOpen((v) => !v)}>
                <MoreVertical size={22} aria-hidden="true" />
              </button>
              {menuOpen && (
                <div className="alq-menu-list" role="menu">
                  <button type="button" role="menuitem" onClick={() => { setMenuOpen(false); changeWritingMode(); }}><ArrowLeftRight size={18} aria-hidden="true" /> Changer de mode</button>
                  <button type="button" role="menuitem" onClick={() => openTools()}><SlidersHorizontal size={18} aria-hidden="true" /> Fichier et outils</button>
                  <button type="button" role="menuitem" onClick={resetAll}><RotateCcw size={18} aria-hidden="true" /> Réinitialiser</button>
                </div>
              )}
            </div>
          )}
        </header>

        {writingMode === null ? (
          // Menu de sélection : quel type d'écriture ? Précède l'outil.
          <div className="mode-picker-section">
            <div className="mode-picker-head">
              <h2>Outils d&apos;écriture</h2>
              <p>Choisissez le mode d&apos;écriture à utiliser.</p>
            </div>
            <div className="mode-picker">
              <button type="button" className="mode-card" onClick={() => selectWritingMode('simple')}>
                <span className="mode-card-icon">
                  <Repeat size={20} strokeWidth={2} aria-hidden="true" />
                </span>
                <span className="mode-card-body">
                  <span className="mode-card-title">Écriture simple</span>
                  <span className="mode-card-desc">Répéter un texte plusieurs fois.</span>
                </span>
                <ChevronRight className="mode-card-chevron" size={18} strokeWidth={2} aria-hidden="true" />
              </button>
              <button type="button" className="mode-card" onClick={() => selectWritingMode('intercalee')}>
                <span className="mode-card-icon">
                  <LinkIcon size={20} strokeWidth={2} aria-hidden="true" />
                </span>
                <span className="mode-card-body">
                  <span className="mode-card-title">Écriture intercalée</span>
                  <span className="mode-card-desc">Insérer un texte entre les versets d&apos;une sourate.</span>
                </span>
                <ChevronRight className="mode-card-chevron" size={18} strokeWidth={2} aria-hidden="true" />
              </button>
              <button type="button" className="mode-card" onClick={() => selectWritingMode('rasmique')}>
                <span className="mode-card-icon">
                  <PenTool size={20} strokeWidth={2} aria-hidden="true" />
                </span>
                <span className="mode-card-body">
                  <span className="mode-card-title">Écriture rasmique</span>
                  <span className="mode-card-desc">Écriture sans points ni voyelles (rasm).</span>
                </span>
                <ChevronRight className="mode-card-chevron" size={18} strokeWidth={2} aria-hidden="true" />
              </button>
              <button type="button" className="mode-card" onClick={() => selectWritingMode('detachee')}>
                <span className="mode-card-icon">
                  <Ungroup size={20} strokeWidth={2} aria-hidden="true" />
                </span>
                <span className="mode-card-body">
                  <span className="mode-card-title">Écriture détachée</span>
                  <span className="mode-card-desc">Chaque lettre écrite isolée selon sa valeur (abjad).</span>
                </span>
                <ChevronRight className="mode-card-chevron" size={18} strokeWidth={2} aria-hidden="true" />
              </button>
            </div>
          </div>
        ) : (
          <div className={'controls-section alq-settings' + (writingMode === 'detachee' ? ' is-detachee' : '')}>
            {/* Mode courant + changement discret */}
            <div className="alq-mode-row">
              <span className="alq-mode-chip">
                {(() => { const Icon = MODE_ICONS[writingMode]; return <Icon size={16} aria-hidden="true" />; })()}
                {MODE_LABELS[writingMode]}
              </span>
              <button type="button" className="alq-text-btn" onClick={changeWritingMode}>Changer</button>
            </div>

            {(writingMode === 'intercalee' || writingMode === 'detachee') && (
              <div className="alq-field">
                <label htmlFor="alq-sourate">{writingMode === 'detachee' ? 'Sourate à détacher (facultatif)' : 'Sourate'}</label>
                <div className="alq-select">
                  <BookOpen size={18} aria-hidden="true" />
                  <select id="alq-sourate" value={interKey} onChange={(e) => (writingMode === 'detachee' ? pickDetachedSourate(e.target.value) : setInterKey(e.target.value))}>
                    <option value="">{sourates.length ? 'Choisir une sourate' : 'Chargement des sourates…'}</option>
                    {sourateOptions.map((s) => (
                      <option key={s.key} value={s.key}>
                        {/* Nom arabe isolé (U+2068…U+2069) : sans ça, le nombre de versets
                            se mêle au texte RTL et s'affiche dans le désordre. */}
                        {'\u2068' + s.name + '\u2069'}{s.verses > 0 ? ` · ${plural(s.verses, 'verset')}` : ''}
                      </option>
                    ))}
                  </select>
                  <ChevronDown size={18} className="alq-select-chevron" aria-hidden="true" />
                </div>
                {writingMode === 'detachee' && (
                  <p className="alq-help">La sourate est copiée dans le texte ci-dessous : raccourcissez-la si besoin. Les suggestions de versets apparaissent aussi pendant la saisie.</p>
                )}
                {writingMode === 'intercalee' && <div className="alq-segmented" role="radiogroup" aria-label="Version du texte de la sourate">
                  {(['simple', 'voyelles'] as const).map((v) => (
                    <button
                      key={v}
                      type="button"
                      role="radio"
                      aria-checked={textVersion === v}
                      className={textVersion === v ? 'is-active' : ''}
                      onClick={() => chooseTextVersion(v)}
                    >
                      {textVersion === v && <Check size={16} aria-hidden="true" />}
                      {v === 'simple' ? 'Sans voyelles' : uthmaniLoading ? <><Spinner /> Chargement…</> : 'Avec voyelles'}
                    </button>
                  ))}
                </div>}
              </div>
            )}

            <div className="alq-field alq-text-field" style={{ position: 'relative' }}>
              <label htmlFor="alq-source">{writingMode === 'intercalee' ? 'Expression à intercaler' : writingMode === 'detachee' ? 'Texte à détacher' : 'Texte à répéter'}</label>
              <textarea
                id="alq-source"
                ref={inputRef}
                rows={1}
                dir="rtl"
                lang="ar"
                className="glass-input top-textarea"
                placeholder="يحبونهم كحب الله..."
                aria-label="Zone de saisie du texte arabe"
                value={inputText}
                onChange={(e) => onInput(e.target.value)}
                onBlur={() => setTimeout(() => setSuggestions([]), 150)}
              />
              {suggestions.length > 0 && (
                <div className="suggestions-container show-panel" role="listbox">
                  {suggestions.map((match, i) => (
                    <div
                      className="suggestion-item"
                      key={i}
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => {
                        setInputText(match);
                        setSuggestions([]);
                      }}
                    >
                      {match}
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="alq-field alq-rep-field">
              <div className="alq-rep-row">
                <label htmlFor="alq-repetitions">Répétitions</label>
                <div className={'alq-stepper' + (repValue === null ? ' is-invalid' : '')}>
                  <button type="button" onClick={() => changeRep(-1)} disabled={repValue !== null && repValue <= 1} aria-label="Une répétition de moins"><Minus size={18} aria-hidden="true" /></button>
                  <input
                    id="alq-repetitions"
                    type="text"
                    inputMode="numeric"
                    pattern="[0-9]*"
                    autoComplete="off"
                    value={repCount}
                    onChange={(e) => {
                      const v = e.target.value.replace(/[^\d]/g, '').slice(0, 5);
                      setRepCount(v);
                      savePref('repCount', v);
                    }}
                    aria-label="Nombre de répétitions"
                    aria-invalid={repValue === null}
                    aria-describedby="alq-rep-help"
                  />
                  <button type="button" onClick={() => changeRep(1)} disabled={repValue !== null && repValue >= config.MAX_TOTAL_REPEAT} aria-label="Une répétition de plus"><Plus size={18} aria-hidden="true" /></button>
                </div>
              </div>
              <p id="alq-rep-help" className={'alq-help' + (repValue === null ? ' is-error' : '')} aria-live="polite">
                {repValue === null
                  ? repetitionError
                  : writingMode === 'intercalee'
                    ? `Expression insérée ${plural(repValue, 'fois', 'fois')} entre chaque verset${selectedSourate && selectedSourate.verses > 0 ? ` (${plural(selectedSourate.verses, 'verset')})` : ''}.`
                    : `Texte écrit ${plural(repValue, 'fois', 'fois')}.`}
              </p>
            </div>

            {writingMode === 'detachee' && detachedPreview && (
              <section className="alq-detached" aria-live="polite" aria-label="Lettres détachées">
                <div className="alq-detached-head">
                  <span className="alq-detached-label">Lettres détachées</span>
                  {detachedPreview.letters.length > DETACHED_PREVIEW && (
                    <button type="button" className="alq-text-btn alq-detached-more" aria-expanded={showAllDetached} onClick={() => setShowAllDetached((v) => !v)}>
                      {showAllDetached ? 'Réduire' : detachedPreview.letters.length > DETACHED_PREVIEW_MAX
                        ? `Afficher ${DETACHED_PREVIEW_MAX.toLocaleString('fr-FR')} lettres`
                        : `Tout afficher (${detachedPreview.letters.length.toLocaleString('fr-FR')})`}
                    </button>
                  )}
                </div>
                <dl className="alq-detached-stats">
                  <div><dt>Lettres</dt><dd>{detachedPreview.letters.length.toLocaleString('fr-FR')}</dd></div>
                  <div className={detachedPreview.total > MAX_DETACHED_TOTAL ? 'is-error' : ''}><dt>À écrire</dt><dd>{detachedPreview.total.toLocaleString('fr-FR')}</dd></div>
                  <div><dt>Parties</dt><dd>{detachedPreview.total > MAX_DETACHED_TOTAL ? '–' : detachedPreview.parts.length.toLocaleString('fr-FR')}</dd></div>
                </dl>
                <ol className={'alq-detached-letters' + (showAllDetached ? ' is-expanded' : '')} dir="rtl" aria-label="Lettres et nombre de répétitions">
                  {detachedPreview.letters.slice(0, detachedShown).map((l, i) => (
                    <li key={i} className="alq-detached-chip">
                      <span className="alq-detached-letter" lang="ar">{l.letter}</span>
                      <span className="alq-detached-value">×{l.value.toLocaleString('fr-FR')}</span>
                    </li>
                  ))}
                </ol>
                {detachedPreview.letters.length > detachedShown && (
                  <p className="alq-help">… et {plural(detachedPreview.letters.length - detachedShown, 'autre lettre', 'autres lettres')} du texte.</p>
                )}
                <p className={'alq-help' + (detachedPreview.total > MAX_DETACHED_TOTAL ? ' is-error' : '')}>
                  Total : {plural(detachedPreview.total, 'lettre')} à écrire une à une.
                  {detachedPreview.total > MAX_DETACHED_TOTAL && ` Maximum ${MAX_DETACHED_TOTAL.toLocaleString('fr-FR')} : raccourcissez le texte.`}
                </p>
                {detachedPreview.total <= MAX_DETACHED_TOTAL && detachedPreview.parts.length > 1 && (
                  <div className="alq-field">
                    <label htmlFor="alq-detached-part">
                      Texte long : {detachedPreview.parts.length} parties de {MAX_DETACHED_LETTERS.toLocaleString('fr-FR')} lettres au plus, à écrire et exporter une à une
                    </label>
                    <div className="alq-select">
                      <Ungroup size={18} aria-hidden="true" />
                      <select id="alq-detached-part" value={detachedPart} onChange={(e) => setDetachedPart(Number(e.target.value))}>
                        {detachedPreview.parts.map((p, i) => (
                          <option key={i} value={i}>
                            {`Partie ${i + 1} sur ${detachedPreview.parts.length} · lettres ${(p.start + 1).toLocaleString('fr-FR')} à ${p.end.toLocaleString('fr-FR')} du texte · ${plural(p.total, 'lettre')}`}
                          </option>
                        ))}
                      </select>
                      <ChevronDown size={18} className="alq-select-chevron" aria-hidden="true" />
                    </div>
                  </div>
                )}
              </section>
            )}

            <div className={'alq-actions' + (writingMode === 'intercalee' ? ' has-secondary' : '')}>
              <button type="button" className="alq-btn-primary" onClick={onGenerate} disabled={repValue === null}>
                Générer le texte
              </button>
              {writingMode === 'intercalee' && (
                <button type="button" className="alq-btn-secondary" onClick={onSourateSeule} title="Insère la sourate seule, sans y intercaler d'expression">
                  <BookOpen size={18} aria-hidden="true" /> Sourate seule
                </button>
              )}
            </div>

            <details className="alq-tools" ref={toolsRef}>
              <summary><SlidersHorizontal size={18} aria-hidden="true" /> Fichier et outils <ChevronDown size={18} className="alq-tools-chevron" aria-hidden="true" /></summary>
              <div className="alq-tools-content">
            <div className="alq-panel-tabs" role="tablist" aria-label="Fichier et outils">
              <button type="button" role="tab" aria-selected={panelTab === 'fichier'} className={panelTab === 'fichier' ? 'is-active' : ''} onClick={() => selectPanelTab('fichier')}>
                <FileText size={16} aria-hidden="true" /> Fichier
              </button>
              <button type="button" role="tab" aria-selected={panelTab === 'outils'} className={panelTab === 'outils' ? 'is-active' : ''} onClick={() => selectPanelTab('outils')}>
                <Circle size={16} aria-hidden="true" /> Outils
              </button>
            </div>

            {panelTab === 'fichier' && (
              <div className="hidden-panel show-panel alq-file-panel">
                <div className="alq-file-actions" role="toolbar" aria-label="Actions sur le résultat">
                  <button type="button" onClick={copyResult} disabled={totalMultiplier === 0 || editingResult}><Copy size={18} aria-hidden="true" /><span>Copier</span></button>
                  <button type="button" onClick={startEditResult} disabled={totalMultiplier === 0 || editingResult}><Pencil size={18} aria-hidden="true" /><span>Modifier</span></button>
                  <button type="button" onClick={shareResult} disabled={totalMultiplier === 0 || editingResult}><Share2 size={18} aria-hidden="true" /><span>Partager</span></button>
                  <button type="button" onClick={onPdf} disabled={totalMultiplier === 0 && accumulatedBlocks.length === 0}><FileDown size={18} aria-hidden="true" /><span>PDF</span></button>
                  <button type="button" onClick={onDoc} disabled={totalMultiplier === 0 && accumulatedBlocks.length === 0}><FileType size={18} aria-hidden="true" /><span>Word</span></button>
                </div>
                <div className="doc-name-row">
                  <input
                    type="text"
                    className="glass-input flex-grow"
                    aria-label="Nom du document"
                    placeholder="Nom du document"
                    value={docName}
                    onChange={(e) => {
                      setDocName(e.target.value);
                      savePref('docName', e.target.value);
                    }}
                  />
                </div>
                <div className="grid-row-1-1">
                  <button type="button" className="alq-btn-tonal" onClick={onAddTemp}>
                    <Plus size={16} aria-hidden="true" /> Cumuler
                  </button>
                  <button type="button" className="alq-btn-tonal is-danger" onClick={onClearTemp} disabled={accumulatedBlocks.length === 0}>
                    <X size={16} aria-hidden="true" /> Vider ({accumulatedBlocks.length})
                  </button>
                </div>

                {accumulatedBlocks.length > 0 && (
                  <>
                    <button
                      type="button"
                      className="alq-btn-tonal alq-acc-toggle"
                      aria-expanded={showAccList}
                      onClick={() => setShowAccList((v) => !v)}
                    >
                      {showAccList ? <ChevronUp size={16} aria-hidden="true" /> : <ChevronDown size={16} aria-hidden="true" />} Blocs cumulés ({accumulatedBlocks.length})
                    </button>

                    {showAccList && (
                      <div className="acc-list">
                        {accumulatedBlocks.map((block, i) => (
                          <div className="acc-item" key={i}>
                            {editingIndex === i ? (
                              <>
                                <textarea
                                  className="glass-input acc-edit-textarea"
                                  value={editDraft.texte}
                                  onChange={(e) => setEditDraft((d) => ({ ...d, texte: e.target.value }))}
                                  aria-label={`Texte du bloc ${i + 1}`}
                                />
                                <div className="acc-edit-row">
                                  <input
                                    type="number"
                                    className="glass-input"
                                    style={{ maxWidth: 110 }}
                                    value={editDraft.totalMultiplier}
                                    min={1}
                                    max={config.MAX_TOTAL_REPEAT}
                                    onChange={(e) => setEditDraft((d) => ({ ...d, totalMultiplier: e.target.value }))}
                                    aria-label={`Répétitions du bloc ${i + 1}`}
                                  />
                                  <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13, color: 'var(--text-gray)' }}>
                                    <input
                                      type="checkbox"
                                      checked={editDraft.isRasmMode}
                                      onChange={(e) => setEditDraft((d) => ({ ...d, isRasmMode: e.target.checked }))}
                                    />
                                    Mode Rasm
                                  </label>
                                </div>
                                <div className="acc-item-actions">
                                  <button type="button" className="acc-btn" onClick={saveEdit}>
                                    <Save size={15} aria-hidden="true" /> Enregistrer
                                  </button>
                                  <button type="button" className="acc-btn" onClick={cancelEdit}>
                                    <X size={15} aria-hidden="true" /> Annuler
                                  </button>
                                </div>
                              </>
                            ) : (
                              <>
                                <div className="acc-item-head">
                                  <span className="acc-item-index">{i + 1}.</span>
                                  <span className="acc-item-text">{htmlToPlainText(block.texte)}</span>
                                </div>
                                <span className="acc-item-meta">
                                  ×{Number(block.totalMultiplier || 0).toLocaleString('fr-FR')}
                                  {block.isRasmMode && <> · <PenTool size={12} aria-hidden="true" /> Rasm</>}
                                </span>
                                <div className="acc-item-actions">
                                  <button
                                    type="button"
                                    className="acc-btn"
                                    onClick={() => moveBlock(i, -1)}
                                    disabled={i === 0}
                                    aria-label={`Monter le bloc ${i + 1}`}
                                  >
                                    <ArrowUp size={15} aria-hidden="true" />
                                  </button>
                                  <button
                                    type="button"
                                    className="acc-btn"
                                    onClick={() => moveBlock(i, 1)}
                                    disabled={i === accumulatedBlocks.length - 1}
                                    aria-label={`Descendre le bloc ${i + 1}`}
                                  >
                                    <ArrowDown size={15} aria-hidden="true" />
                                  </button>
                                  <button type="button" className="acc-btn" onClick={() => startEdit(i)}>
                                    <Pencil size={15} aria-hidden="true" /> Modifier
                                  </button>
                                  <button type="button" className="acc-btn acc-btn-danger" onClick={() => removeBlock(i)}>
                                    <Trash2 size={15} aria-hidden="true" /> Supprimer
                                  </button>
                                </div>
                              </>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </>
                )}
              </div>
            )}

            {panelTab === 'fichier' && (
              <button type="button" className={'alq-btn-tonal alq-search-toggle' + (showSearch ? ' is-active' : '')} aria-expanded={showSearch} onClick={toggleSearch}>
                <Search size={16} aria-hidden="true" /> {showSearch ? 'Fermer la recherche' : 'Rechercher dans le texte'}
              </button>
            )}
            {panelTab === 'fichier' && showSearch && (
              <div className="hidden-panel search-container glass-input show-panel">
                <input
                  type="text"
                  className="search-input-inner"
                  placeholder="Mot à rechercher"
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  aria-label="Rechercher un mot dans le texte"
                />
                <span className="search-count-text" aria-live="polite">
                  {preview.searchCount != null
                    ? preview.searchCount > 0
                      ? `${preview.searchCount.toLocaleString('fr-FR')} trouvés`
                      : '0 trouvé'
                    : ''}
                </span>
              </div>
            )}

            {showOrnement && (
              <div className="hidden-panel show-panel">
                {!ornementSource ? (
                  <p className="orne-hint orne-overflow" role="status">Ce texte est trop volumineux pour l’ornement sur téléphone. Réduisez les répétitions pour ouvrir cet outil. Le résultat complet reste disponible dans Fichier.</p>
                ) : !ornementSourceText ? (
                  <p className="orne-hint">
                    Écrivez d&apos;abord un texte (bouton « Écrire », ou « Combiner le texte » en mode intercalé) pour
                    pouvoir y gonfler des lettres.
                  </p>
                ) : ornementDetected.length ? (
                  <>
                    <span className="orne-label">
                      Lettres à gonfler <span className="orne-hint-inline">(chaque occurrence devient une boucle)</span>
                    </span>
                    <div className="orne-letters" role="group" aria-label="Lettres à gonfler">
                      {ornementDetected.map((l) => (
                        <button
                          key={l.char}
                          type="button"
                          className={'orne-letter' + (ornementLetters.includes(l.char) ? ' is-active' : '')}
                          onClick={() => toggleOrnementLetter(l.char)}
                          aria-pressed={ornementLetters.includes(l.char)}
                          title={l.name}
                        >
                          {l.char}
                        </button>
                      ))}
                    </div>

                    <label className="orne-label" htmlFor="ornement-voeu">
                      Vœu ou verset — répété dans chaque boucle
                    </label>
                    <textarea
                      id="ornement-voeu"
                      className="glass-input orne-inner-input"
                      value={ornementVoeu}
                      onChange={(e) => setOrnementVoeu(e.target.value)}
                      placeholder="اللهم ارزقني…"
                      aria-label="Texte à écrire dans les boucles"
                    />

                    <div className="slider-container orne-scale">
                      <div className="alq-slider-heading">
                        <label className="slider-label" htmlFor="ornement-scale">
                          Taille du vœu et des lettres gonflées
                        </label>
                        <output htmlFor="ornement-scale">{ornementScale} %</output>
                      </div>
                      <div className="orne-scale-row">
                        <button
                          type="button"
                          className="orne-scale-btn"
                          onClick={() => changeOrnementScale(ornementScale - 10)}
                          disabled={ornementScale <= ORNE_SCALE_MIN}
                          aria-label="Réduire le vœu et les lettres gonflées"
                        >
                          −
                        </button>
                        <input
                          type="range"
                          id="ornement-scale"
                          className="slider"
                          min={ORNE_SCALE_MIN}
                          max={ORNE_SCALE_MAX}
                          step={10}
                          value={ornementScale}
                          onChange={(e) => changeOrnementScale(parseInt(e.target.value, 10))}
                        />
                        <button
                          type="button"
                          className="orne-scale-btn"
                          onClick={() => changeOrnementScale(ornementScale + 10)}
                          disabled={ornementScale >= ORNE_SCALE_MAX}
                          aria-label="Agrandir le vœu et les lettres gonflées"
                        >
                          +
                        </button>
                      </div>
                      <p className="orne-hint">
                        Seules les lettres gonflées et le vœu changent de taille ; les lettres et mots voisins
                        restent inchangés. Les lignes sont justifiées (liaisons allongées) ; les rangées sont compactes,
                        séparées par un écart régulier.
                      </p>
                    </div>

                    <button type="button" className="alq-btn-primary" onClick={onPrintOrnement} disabled={!ornementLetters.length}>
                      <Printer size={16} strokeWidth={2} aria-hidden="true" /> Télécharger le PDF
                    </button>
                    <p className="orne-hint">
                      Le PDF vectoriel est téléchargé directement au format A4 portrait, avec ses numéros de page. Vous choisirez
                      d&apos;abord l&apos;ouverture et/ou la fermeture à ajouter autour du texte.
                    </p>
                  </>
                ) : (
                  <p className="orne-hint">
                    Ce texte ne contient aucune lettre à boucle. Les lettres possibles sont م ه ص ض ط.
                  </p>
                )}
              </div>
            )}

            {panelTab === 'outils' && <div className="slider-container">
              <div className="alq-slider-heading"><label className="slider-label" htmlFor="alq-font-size">Taille du texte</label><output htmlFor="alq-font-size">{fontSize} px</output></div>
              <input
                type="range"
                id="alq-font-size"
                className="slider"
                min="12"
                max="60"
                value={fontSize}
                onChange={(e) => {
                  setFontSize(parseInt(e.target.value, 10));
                  savePref('fontSize', e.target.value);
                }}
              />
            </div>}
              </div>
            </details>
          </div>
        )}

        {/* Aperçu — absent du menu de choix du mode (rien à y montrer) */}
        {writingMode !== null && (
        <section className="output-section alq-result" aria-labelledby="alq-result-title">
          <div className="alq-result-header">
            <h2 id="alq-result-title"><FileText size={18} aria-hidden="true" /> {showOrnement ? 'Ornement' : 'Résultat'}</h2>
          </div>
          {/* Une seule ligne de repères : quoi, combien, et l'état (modifié). */}
          {totalMultiplier > 0 && !showOrnement && (
            <p className="alq-result-meta" role="status">
              {resultEdited ? (
                <span className="alq-result-tag">Texte modifié</span>
              ) : (
                <span className="alq-result-badge">
                  <bdi dir="auto">{htmlToPlainText(baseText)}</bdi>
                  <span>× {totalMultiplier.toLocaleString('fr-FR')}</span>
                </span>
              )}
              <button type="button" className="alq-result-hint alq-link" onClick={() => openTools('fichier')}>Copier, partager ou exporter : onglet Fichier</button>
            </p>
          )}
          {showOrnement && ornementSource && ornementLetters.length > 0 ? (
            <div className="orne-stage glass-panel">
              <OrneePhrasePiece
                ref={ornementSvgRef}
                phrase={ornementPhrase}
                letters={ornementLetters}
                segments={ornementSegments}
                innerText={ornementVoeu}
                scale={ornementScale / 100}
              />
            </div>
          ) : totalMultiplier > 0 && editingResult ? (
            <div className="alq-result-edit">
              <textarea
                className="output-area alq-result-editor"
                style={{ fontSize: fontSize + 'px' }}
                value={resultDraft}
                onChange={(e) => setResultDraft(e.target.value)}
                aria-label="Modifier le texte du résultat"
                dir="rtl"
                autoFocus
              />
              <div className="alq-result-edit-actions">
                <button type="button" className="alq-edit-cancel" onClick={cancelEditResult}><X size={16} aria-hidden="true" /> Annuler</button>
                <button type="button" className="alq-edit-save" onClick={saveEditResult}><Check size={16} aria-hidden="true" /> Enregistrer</button>
              </div>
            </div>
          ) : totalMultiplier > 0 ? (
            <div
              className="output-area glass-panel"
              style={{ fontSize: fontSize + 'px' }}
              tabIndex={0}
              aria-label="Texte généré"
              dangerouslySetInnerHTML={{ __html: preview.html }}
            />
          ) : <p className="alq-result-empty">Saisissez votre texte puis touchez « Générer le texte » : le résultat s’affiche ici.</p>}
        </section>
        )}
      </div>

      {/* Popup options Word / PDF — même choix ouverture/fermeture pour les deux formats. */}
      {popupOpen && (
        <AccessibleModal className="popup-overlay" onClose={() => setPopupOpen(false)} label="Options du document">
          <div className="popup-content glass-panel">
            <div className="popup-title">
              {popupFormat === 'docx' ? <FileType size={18} aria-hidden="true" /> : <FileDown size={18} aria-hidden="true" />}
              {popupFormat === 'orne'
                ? 'Télécharger l’ornement en PDF'
                : popupFormat === 'pdf'
                  ? 'Générer le document PDF'
                  : 'Générer le document Word (.docx)'}
            </div>
            <button className="popup-item" onClick={() => triggerExport(true, true)}>
              Avec ouverture et fermeture
            </button>
            <button className="popup-item" onClick={() => triggerExport(true, false)}>
              Avec ouverture seulement
            </button>
            <button className="popup-item" onClick={() => triggerExport(false, true)}>
              Avec fermeture seulement
            </button>
            <button className="popup-item" onClick={() => triggerExport(false, false)}>
              Sans ouverture ni fermeture
            </button>
          </div>
        </AccessibleModal>
      )}

      {/* Progression */}
      {progress && (
        <div className="popup-overlay">
          <div className="popup-content glass-panel" style={{ textAlign: 'center' }}>
            <h3 style={{ marginTop: 0, color: 'var(--accent-blue)' }}>Génération en cours</h3>
            <div className="progress-bar-container">
              <div className="progress-bar-fill" style={{ width: progress.pct + '%' }} />
            </div>
            <p style={{ fontSize: 14, color: 'var(--text-gray)' }} aria-live="polite">
              {progress.text}
            </p>
          </div>
        </div>
      )}

      {toast && <div className={'toast-notification ' + (toast.type === 'error' ? 'toast-error' : 'toast-info')}>{toast.msg}</div>}
    </div>
  );
}
