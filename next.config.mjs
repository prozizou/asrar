/** @type {import('next').NextConfig} */
import { buildCsp } from './lib/csp.js';
import { emulatorConfig } from './lib/emulatorConfig.js';
import { readFileSync } from 'node:fs';

// Le numéro du build reste fidèle au service worker, même sans SW actif.
const appVersion = readFileSync(new URL('./public/sw.js', import.meta.url), 'utf8').match(/\bSW_VERSION\s*=\s*['"]([^'"]+)['"]/)?.[1];
if (!appVersion) throw new Error('Version du service worker introuvable.');

// L'API vit désormais DANS cette app (pages/api/* + server/*) : plus de proxy
// externe. On conserve le lien court /s (aperçu Open Graph + redirection +
// comptage parrainage) et on redirige les anciennes URLs .html du site statique
// vers les routes React, pour que TOUS les liens déjà partagés continuent de
// fonctionner.

// Hôte de la passerelle APK (= BRIDGE_HOST de lib/pwaMigration.js).
const BRIDGE_HOST = 'asrarpro.com';

// Anciennes pages statiques → nouvelles routes SPA.
// Le Marché vit sur /marche (l'accueil / renvoie au menu, app/page.tsx).
const LEGACY = [
  ['/thalsams', '/menu/outils'],
  ['/thalsams/thalsams.html', '/menu/outils'],
  ['/formation', '/menu/ressources'],
  ['/formation/formation.html', '/menu/ressources'],
  ['/index.html', '/'],
  ['/auth/auth.html', '/'],
  ['/accueil/accueil.html', '/'],
  ['/asrar/asrar.html', '/asrar'],
  ['/marche/marche.html', '/marche'],
  ['/menu/marche', '/marche'], // la famille Marché ouvre directement le Marché
  ['/boutique/boutique.html', '/boutique'],
  ['/bibliotheque/bibliotheque.html', '/bibliotheque'],
  ['/don/don.html', '/don'],
  ['/abajad/abajad.html', '/abajad'],
  ['/abjad', '/abajad'],
  ['/parrainage/parrainage.html', '/parrainage'],
  ['/combinaisons/combinaisons.html', '/combinaisons'],
  ['/planete/planete.html', '/planete'],
  ['/rouwhania/index.html', '/rouwhania'],
  ['/geomancie/tourab.html', '/geomancie'],
  ['/alqalam/index.html', '/alqalam'],
  // Module « Noms d'Allah » supprimé (2026-09-20) — vieux favoris/liens
  // renvoyés vers le tableau de bord plutôt que de laisser un 404 sec.
  ['/Benefits/index.html', '/menu'],
  ['/benefits', '/menu'],
  // Tafsir al-Ahlam et le générateur de talisman Wafq supprimés : les anciens
  // liens mènent aux Outils et aux Hatims (/wafq/carre, toujours en place).
  ['/tafsir', '/menu/outils'],
  ['/wafq', '/wafq/carre'],
];

// Content-Security-Policy — définition dans lib/csp.js (source unique).
// Voir son en-tête : un nonce par requête a été essayé puis abandonné (a
// cassé signInWithPopup en production, erreur Firebase auth/internal-error).
const emulator = emulatorConfig(process.env);
const CSP = buildCsp({ emulators: !!emulator });

const SECURITY_HEADERS = [
  { key: 'Content-Security-Policy', value: CSP },
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'X-Frame-Options', value: 'SAMEORIGIN' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  // microphone=(self) — PAS () — depuis l'enregistrement d'un vocal dans la
  // discussion d'un zikr collectif (app/zikr/page.tsx, MediaRecorder),
  // demandé explicitement. Reste refusé à tout contenu tiers embarqué
  // (aucune origine cross-site autorisée) : seul CE site peut demander l'accès.
  { key: 'Permissions-Policy', value: 'camera=(), microphone=(self), payment=(), usb=(), geolocation=(self)' },
  { key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains; preload' },
];

const nextConfig = {
  distDir: emulator ? '.next-auth' : '.next',
  ...(emulator ? { typescript: { tsconfigPath: 'tsconfig.auth.json' } } : {}),
  reactStrictMode: true,
  env: { NEXT_PUBLIC_APP_VERSION: appVersion },

  // --- Minification / poids des bundles ---
  // swcMinify (JS/CSS) est actif par défaut sur Next 14 ; on ajoute :
  compress: true, // compression gzip/brotli des réponses servies par Next.
  productionBrowserSourceMaps: false, // pas de source maps publiques en prod (bundle plus léger).
  compiler: {
    // On retire les console.* en production (sauf error/warn) → moins de JS livré.
    removeConsole: process.env.NODE_ENV === 'production' ? { exclude: ['error', 'warn'] } : false,
  },

  // --- Images : formats modernes (WebP/AVIF) pour <Image> et hôtes distants autorisés ---
  images: {
    formats: ['image/avif', 'image/webp'],
    // Hôtes que l'optimiseur next/image est autorisé à traiter (cf. components/SmartImage.js) :
    // Cloudinary (boutique/marché/secrets) + avatars Google (auth). Toute autre URL externe
    // (legacy, saisie libre côté admin) passe en `unoptimized` plutôt que planter.
    remotePatterns: [
      { protocol: 'https', hostname: 'res.cloudinary.com' },
      { protocol: 'https', hostname: '*.googleusercontent.com' },
    ],
    minimumCacheTTL: 60 * 60 * 24 * 30, // 30 jours de cache pour l'optimiseur d'images.
  },

  // HarfBuzz (moteur de formes arabes de l'Ornement, lib/alqalamShaper.js)
  // est livré en module Emscripten « universel » : il contient une branche
  // Node (`import('module')`, `require('fs')`…) jamais exécutée dans le
  // navigateur. Côté client, ces modules Node sont déclarés absents pour que
  // webpack n'essaie pas de les empaqueter. Le .wasm, lui, est émis comme
  // asset (`new URL('harfbuzz.wasm', import.meta.url)`).
  webpack(config, { isServer }) {
    if (!isServer) {
      config.resolve.fallback = { ...(config.resolve.fallback || {}), module: false, fs: false, path: false, url: false };
      // Tous les navigateurs ciblés gèrent async/await (le module HarfBuzz
      // l'utilise au premier niveau, chargé à la demande) : le déclarer évite
      // un avertissement de compilation sans effet.
      config.output.environment = { ...(config.output.environment || {}), asyncFunction: true };
    }
    return config;
  },

  async headers() {
    return [
      // En-têtes de sécurité : sur toutes les routes.
      { source: '/:path*', headers: SECURITY_HEADERS },
      // Assets versionnés Next : immuables → cache navigateur d'un an.
      {
        source: '/_next/static/:path*',
        headers: [{ key: 'Cache-Control', value: 'public, max-age=31536000, immutable' }],
      },
      // Police calligraphique de l'Ornement (≈ 500 Ko, lib/alqalamShaper.js) :
      // téléchargée une fois, puis servie depuis le cache.
      {
        source: '/fonts/:path*',
        headers: [{ key: 'Cache-Control', value: 'public, max-age=2592000, stale-while-revalidate=86400' }],
      },
      // Sonde de la passerelle APK (lib/pwaMigration.js) : lue depuis l'APK
      // (www) sur asrarpro.com, jamais mise en cache.
      {
        source: '/apk-bridge.json',
        headers: [
          { key: 'Access-Control-Allow-Origin', value: '*' },
          { key: 'Cache-Control', value: 'no-store' },
        ],
      },
      // Assets statiques de l'app (logos, icônes) : cache long + revalidation.
      {
        source: '/assets/:path*',
        headers: [{ key: 'Cache-Control', value: 'public, max-age=2592000, stale-while-revalidate=86400' }],
      },
    ];
  },

  async rewrites() {
    return [
      // Lien court de partage : /s?k=…&i=…&r=… → fonction api/share (OG + redirect).
      { source: '/s', destination: '/api/share' },
      // Adresse courte à taper pour installer l'application : servie SANS
      // redirection (une redirection relancerait l'ancien APK, lib/pwaMigration.js).
      { source: '/installer', destination: '/decouvrir/installer' },
    ];
  },
  async redirects() {
    return [
      // Adresse sans « www » : passerelle de l'ancien APK (lib/pwaMigration.js,
      // BRIDGE_*). Seules la page relais, sa sonde et ses fichiers y sont servis ;
      // tout le reste renvoie vers www.asrarpro.com, l'adresse unique du site.
      { source: '/', has: [{ type: 'host', value: BRIDGE_HOST }], destination: 'https://www.asrarpro.com/', permanent: false },
      {
        source: '/:path((?!_next/|assets/|fonts/|decouvrir/passer-au-web|apk-bridge\\.json|favicon|icon|apple-touch|manifest\\.json).*)',
        has: [{ type: 'host', value: BRIDGE_HOST }],
        destination: 'https://www.asrarpro.com/:path',
        permanent: false,
      },
      // L'application s'ouvre sur le menu ; les anciens liens produit/boutique
      // (/?item=, /?shop=) vont au Marché. Next conserve la chaîne de requête.
      // Fait ici (307 côté serveur) plutôt que dans app/page.tsx, dont la
      // redirection n'arrive qu'après le rendu en flux (réponse 200).
      { source: '/', has: [{ type: 'query', key: 'item' }], destination: '/marche', permanent: false },
      { source: '/', has: [{ type: 'query', key: 'shop' }], destination: '/marche', permanent: false },
      { source: '/', destination: '/menu', permanent: false },
      ...LEGACY.map(([source, destination]) => ({ source, destination, permanent: false })),
    ];
  },
};

export default nextConfig;
