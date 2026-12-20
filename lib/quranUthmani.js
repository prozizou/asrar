// Texte coranique intégral, partagé par Al-Qalam (lib/alqalam.js) et Abajad
// (app/abajad/page.tsx). Module léger : aucune dépendance, pour que la page
// Abajad n'embarque pas tout Al-Qalam.
const DATA_TIMEOUT_MS = 8000;

// ── Texte coranique intégral (graphie Uthmani, avec voyelles/symboles) ─────
// Source publique reconnue (alquran.cloud, édition « quran-uthmani », texte
// Uthmani standard avec tashkeel complet) — utilisée pour proposer, en plus
// de la version sans voyelles déjà en base (sourate/{clé}.contenu), une
// version « avec voyelles et symboles » en intercalation. Aucun texte
// coranique n'est saisi à la main ici : uniquement récupéré depuis cette API.
const QURAN_UTHMANI_URL = 'https://api.alquran.cloud/v1/quran/quran-uthmani';
const QURAN_CACHE_KEY = 'cali_quran_uthmani_cache';
let quranUthmaniPromise = null;

// Récupère les 114 sourates (une seule fois, mise en cache mémoire +
// localStorage pour réutilisation hors-ligne). Renvoie null si l'API et le
// cache sont tous deux indisponibles — jamais d'exception qui casserait l'UI.
export function loadQuranUthmani() {
  if (quranUthmaniPromise) return quranUthmaniPromise;
  quranUthmaniPromise = (async () => {
    try {
      const res = await fetch(QURAN_UTHMANI_URL, { signal: AbortSignal.timeout(DATA_TIMEOUT_MS) });
      if (!res.ok) throw new Error('API Coran indisponible');
      const json = await res.json();
      const surahs = json && json.data && json.data.surahs;
      if (!Array.isArray(surahs) || surahs.length !== 114) throw new Error('Réponse API Coran invalide.');
      try {
        localStorage.setItem(QURAN_CACHE_KEY, JSON.stringify(surahs));
      } catch {}
      return surahs;
    } catch {
      try {
        const cached = JSON.parse(localStorage.getItem(QURAN_CACHE_KEY) || 'null');
        if (Array.isArray(cached) && cached.length === 114) return cached;
      } catch {}
      quranUthmaniPromise = null; // permet de réessayer au prochain appel
      return null;
    }
  })();
  return quranUthmaniPromise;
}
