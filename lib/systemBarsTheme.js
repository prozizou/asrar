// Réglages des barres système selon le thème de l'app (components/SystemBarsTheme.js).

/** Style SystemBars : « LIGHT » = icônes sombres sur fond clair. */
export function systemBarsStyle(theme) {
  return theme === 'light' ? 'LIGHT' : 'DARK';
}

/** Couleur theme-color du navigateur (fond de page du thème). */
export function themeColor(theme) {
  return theme === 'light' ? '#f4f4f5' : '#121212';
}
