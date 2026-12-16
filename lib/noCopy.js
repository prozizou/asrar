'use client';
// Protection du contenu : aucun texte de l'app n'est sélectionnable ni
// copiable (CSS user-select: none dans app/globals.css + ce garde-fou JS pour
// les menus système « Copier / Tout sélectionner »). Les champs de saisie
// restent pleinement utilisables (coller un numéro, corriger un message).

/** @param {EventTarget|null} target */
export function isEditableTarget(target) {
  const el = /** @type {any} */ (target);
  if (!el || typeof el.closest !== 'function') return false;
  return !!el.closest('input, textarea, select, [contenteditable=""], [contenteditable="true"]');
}

/** Installe les écouteurs ; renvoie la fonction de retrait. */
export function installNoCopy(doc = document) {
  const block = (event) => { if (!isEditableTarget(event.target)) event.preventDefault(); };
  const events = ['copy', 'cut', 'selectstart', 'contextmenu', 'dragstart'];
  events.forEach((name) => doc.addEventListener(name, block, true));
  return () => events.forEach((name) => doc.removeEventListener(name, block, true));
}
