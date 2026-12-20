// lib/modulesCatalog.tsx — SOURCE UNIQUE des modules de l'app et de leur
// rangement en familles. Utilisée par le tableau de bord (app/menu/page.tsx),
// les pages de catégorie (app/menu/[categorie]/page.tsx) et la recherche
// (app/menu/MenuSearch.js) : un module ajouté ici apparaît partout, et ne
// peut plus être dupliqué d'un écran à l'autre (revue design : « Zikr
// collectif, Al Qalam, Hatims, Secret Mystique apparaissent dans Accès
// rapide PUIS dans les catégories »).
//
// Les icônes sont des ÉLÉMENTS déjà rendus (JSX) et non des références de
// composant : c'est ce qui permet de passer un module tel quel d'un
// composant serveur à un composant client (app/menu/MenuItemTile.js).
// La logique de recherche, elle, vit dans lib/moduleSearch.js — sans JSX,
// donc testable directement.
import type { ReactNode } from 'react';
import {
  Scroll, Globe, Sparkles, Users, Wand2, BookOpen, Gift,
  Feather, Grid3x3, Hash, Moon, Layers, Calendar, Video, MessagesSquare,
  Store, ShoppingBag, ClipboardList, Calculator,
} from 'lucide-react';

export interface ModuleTile {
  icon: ReactNode;
  label: string;
  desc: string;
  href: string;
  /** Termes du domaine qui ne figurent pas dans le nom mais par lesquels on
   *  cherche le module (« carré magique » → Hatims, « tourab » → Géomancie). */
  keywords: string[];
  /** Module d'une famille à accès premium (cadenas sur sa tuile). Renseigné
   *  automatiquement à partir du `badge` de la famille. */
  premium?: boolean;
}

export interface ModuleCategory {
  slug: string;
  title: string;
  icon: ReactNode;
  /** Palier d'abonnement requis, affiché en badge explicite (revue design :
   *  « 1 An » seul n'était pas compréhensible). */
  badge?: string;
  /** Famille qui ouvre directement un module au lieu de sa page de sous-menu
   *  (Marché : Ma boutique et Commandes sont dans l'en-tête du Marché). */
  href?: string;
  items: ModuleTile[];
}

const ICON = { size: 26, strokeWidth: 1.75 };
const CAT_ICON = { size: 22, strokeWidth: 1.75 };

const RAW_CATEGORIES: ModuleCategory[] = [
  // Le Marché a été la page d'accueil ; l'application s'ouvre désormais sur le
  // menu (app/page.tsx) et le Marché en est la première famille, pour que les
  // visiteurs découvrent aussi les autres modules.
  {
    slug: 'marche',
    title: 'Marché',
    href: '/marche',
    icon: <Store {...CAT_ICON} />,
    items: [
      { icon: <Store {...ICON} />, label: 'Marché Mystique', desc: 'Produits et boutiques', href: '/marche', keywords: ['marche', 'acheter', 'produits', 'boutiques', 'vendeurs', 'commander'] },
      { icon: <ShoppingBag {...ICON} />, label: 'Ma Boutique', desc: 'Vendre sur le Marché', href: '/boutique', keywords: ['vendre', 'vendeur', 'boutique', 'produits', 'statistiques'] },
      { icon: <ClipboardList {...ICON} />, label: 'Demandes', desc: 'Demandes et commandes', href: '/commandes', keywords: ['commandes', 'demandes', 'achats', 'suivi'] },
    ],
  },
  {
    slug: 'spiritualite',
    title: 'Spiritualité',
    icon: <Moon {...CAT_ICON} />,
    items: [
      { icon: <Users {...ICON} />, label: 'Zikr collectif', desc: 'Dhikr en groupe', href: '/zikr', keywords: ['dhikr', 'tasbih', 'chapelet', 'groupe', 'hatim'] },
      { icon: <MessagesSquare {...ICON} />, label: 'Asrar-chat', desc: 'Messagerie et vente de contenus', href: '/asrar-chat', keywords: ['chat', 'messagerie', 'discussion', 'groupe', 'chaine', 'telegram', 'whatsapp', 'vendre', 'acheter', 'marketplace', 'formation'] },
      { icon: <Video {...ICON} />, label: 'Visioconférence', desc: 'Réunions Google Meet', href: '/visio', keywords: ['google meet', 'meet', 'video', 'reunion', 'cours', 'conference', 'visio'] },
      { icon: <Wand2 {...ICON} />, label: 'Rouwhanes', desc: "Noms d'anges et vœu", href: '/rouwhania', keywords: ['anges', 'rouhanya', 'rouwhania', 'voeu'] },
    ],
  },
  {
    slug: 'sciences-traditionnelles',
    title: 'Sciences traditionnelles',
    icon: <Layers {...CAT_ICON} />,
    badge: 'Accès premium',
    items: [
      { icon: <Feather {...ICON} />, label: 'Al Qalam', desc: 'Verset en calligraphie', href: '/alqalam', keywords: ['calligraphie', 'ecriture', 'qalam', 'verset'] },
      { icon: <Grid3x3 {...ICON} />, label: 'Géomancie', desc: 'Tirage géomantique', href: '/geomancie', keywords: ['tourab', 'tirage', 'raml', 'khatt'] },
      { icon: <Calculator {...ICON} />, label: 'Abajad', desc: 'Valeur abjad d’un texte arabe', href: '/abajad', keywords: ['abjad', 'abajad', 'jumal', 'hisab', 'valeur', 'verset', 'sourate', 'coran', 'numerologie', 'maghrebi', 'mashreqi'] },
      { icon: <Hash {...ICON} />, label: 'Hatims', desc: 'Carrés numériques', href: '/wafq/carre', keywords: ['carre magique', 'kanzou', 'wafq', 'carres numeriques', 'export word', 'word'] },
    ],
  },
  {
    slug: 'ressources',
    title: 'Ressources',
    icon: <BookOpen {...CAT_ICON} />,
    items: [
      { icon: <BookOpen {...ICON} />, label: 'Bibliothèque', desc: 'Livres et manuscrits', href: '/bibliotheque', keywords: ['livres', 'manuscrits', 'almaqtab', 'lecture'] },
      { icon: <Scroll {...ICON} />, label: 'Secret Mystique', desc: 'Secrets et invocations', href: '/asrar', keywords: ['asrar', 'sirr', 'secrets', 'invocations'] },
    ],
  },
  {
    slug: 'outils',
    title: 'Outils',
    icon: <Sparkles {...CAT_ICON} />,
    items: [
      { icon: <Sparkles {...ICON} />, label: 'Combinaisons', desc: 'Les 99 Noms par calcul', href: '/combinaisons', keywords: ['associations', 'calcul', '99 noms'] },
      { icon: <Globe {...ICON} />, label: 'Planète', desc: 'Heure planétaire du moment', href: '/planete', keywords: ['heure planetaire', 'mars', 'mercure', 'astrologie'] },
      { icon: <Calendar {...ICON} />, label: 'Date du jour', desc: 'Date hijri et grégorienne', href: '/hijri', keywords: ['hijri', 'calendrier', 'islamique', 'date', 'mois', 'aladhan'] },
      { icon: <Gift {...ICON} />, label: 'Parrainage', desc: 'Inviter des proches', href: '/parrainage', keywords: ['inviter', 'filleul', 'abonnement', 'referral'] },
    ],
  },
];

// Chaque module d'une famille à accès premium porte le drapeau `premium` : la
// tuile affiche alors un cadenas, partout (Favoris, Continuer, page de famille).
export const CATEGORIES: ModuleCategory[] = RAW_CATEGORIES.map((c) => ({
  ...c,
  items: c.items.map((it) => ({ ...it, premium: !!c.badge })),
}));

/** Tous les modules, à plat — pour la recherche et pour résoudre un href
 *  (favoris/récents) en tuile complète. */
export const ALL_MODULES: ModuleTile[] = CATEGORIES.flatMap((c) => c.items);

export function findCategory(slug: string): ModuleCategory | undefined {
  return CATEGORIES.find((c) => c.slug === slug);
}

/** Catégorie d'un module, pour situer un résultat de recherche. */
export function categoryOf(href: string): ModuleCategory | undefined {
  return CATEGORIES.find((c) => c.items.some((it) => it.href === href));
}
