'use client';
// Couleur des icônes de la barre d'état et de la barre de navigation Android
// selon le thème de l'app.
//
// L'APK est en affichage bord à bord : les barres système sont transparentes
// au-dessus du site. Sans réglage, leurs icônes suivent le thème du TÉLÉPHONE
// (blanches s'il est en mode sombre) — invisibles sur le fond clair du thème
// « clair » d'Asrar Pro. Ici, les icônes suivent le thème de l'APP :
// sombres en thème clair, claires en thème sombre. Plugin SystemBars de
// Capacitor 8 (intégré au bridge, aucun nouvel APK nécessaire).
// Navigateur / PWA : la balise theme-color suit aussi le thème.
import { useEffect } from 'react';
import { systemBarsStyle, themeColor } from '@/lib/systemBarsTheme';

export default function SystemBarsTheme() {
  useEffect(() => {
    const html = document.documentElement;
    let last = '';
    const apply = () => {
      const theme = html.getAttribute('data-theme') === 'light' ? 'light' : 'dark';
      if (theme === last) return;
      last = theme;
      document.querySelectorAll('meta[name="theme-color"]').forEach((m) => m.setAttribute('content', themeColor(theme)));
      const cap = window.Capacitor;
      if (!cap?.isNativePlatform?.()) return;
      import('@capacitor/core')
        .then(({ SystemBars }) => SystemBars.setStyle({ style: systemBarsStyle(theme) }))
        .catch(() => { /* ancien APK sans SystemBars : sans effet */ });
    };
    apply();
    // Bascule clair/sombre (menu) : data-theme change sur <html>.
    const observer = new MutationObserver(apply);
    observer.observe(html, { attributes: true, attributeFilter: ['data-theme'] });
    // Retour dans l'app : Android peut avoir réappliqué le style du téléphone.
    const onVisible = () => { if (document.visibilityState === 'visible') { last = ''; apply(); } };
    document.addEventListener('visibilitychange', onVisible);
    return () => { observer.disconnect(); document.removeEventListener('visibilitychange', onVisible); };
  }, []);
  return null;
}
