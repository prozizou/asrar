'use client';
import { useEffect, useRef } from 'react';

let locks = 0, previousOverflow = '';

// Le dialogue natif assure l'inertie de l'arrière-plan et la navigation Tab,
// y compris pour les fenêtres imbriquées. Le focus revient au déclencheur.
// `persistent` : fenêtre obligatoire. Le bouton retour d'Android (Chrome,
// application installée) ferme un <dialog> modal sans passer par un
// « cancel » annulable dès le second appui (protection anti-piège du
// navigateur) : on la rouvre aussitôt tant que le composant la veut ouverte.
// `backdropClose` : un appui hors de la fenêtre la ferme — seulement si l'appui
// a COMMENCÉ hors de la fenêtre. Sur téléphone, le clavier qui se referme
// décale la mise en page entre l'appui et le relâchement : le « click » finit
// sur le fond et fermait la fenêtre (photo + légende perdues dans Asrar Chat,
// 30/12/2026).
export default function Modal({ children, className = '', label = undefined, labelledBy = undefined, onClose = undefined, open = true, role = 'dialog', persistent = false, backdropClose = true }) {
  const ref = useRef(null);
  const pressedBackdrop = useRef(false);
  const close = useRef(onClose); close.current = onClose;
  useEffect(() => {
    if (!open || !ref.current) return undefined;
    const node = ref.current, previous = document.activeElement;
    if (!locks++) { previousOverflow = document.body.style.overflow; document.body.style.overflow = 'hidden'; }
    node.showModal();
    let active = true;
    // Fermeture imposée par le navigateur (bouton retour d'Android au second
    // appui, sans « cancel ») : fenêtre obligatoire ou sans onClose → rouverte ;
    // sinon le composant est prévenu (au lieu de rester monté mais invisible).
    const reopen = () => {
      if (!active || !node.isConnected || node.open) return;
      if (persistent || !close.current) node.showModal();
      else close.current();
    };
    node.addEventListener('close', reopen);
    return () => {
      active = false;
      node.removeEventListener('close', reopen);
      if (node.open) node.close();
      if (!--locks) document.body.style.overflow = previousOverflow;
      const remaining = document.querySelector('dialog[open]');
      if (previous instanceof HTMLElement && previous.isConnected && (!remaining || remaining.contains(previous))) previous.focus();
    };
  }, [open, persistent]);
  if (!open) return null;
  return <dialog ref={ref} className={'app-dialog ' + className} role={role} aria-label={label} aria-labelledby={labelledBy}
    tabIndex={-1}
    onKeyDown={(event) => {
      if (event.key === 'Escape') event.stopPropagation();
      if (event.key !== 'Tab') return;
      const node = event.currentTarget;
      const focusable = [...node.querySelectorAll('a[href],button,input,select,textarea,iframe,[tabindex]')]
        .filter((element) => element.tabIndex >= 0 && !element.matches(':disabled') && element.getClientRects().length > 0 && getComputedStyle(element).visibility !== 'hidden');
      const first = focusable[0], last = focusable.at(-1);
      if (!first) { event.preventDefault(); node.focus(); }
      else if (event.shiftKey && (document.activeElement === first || document.activeElement === node)) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && (document.activeElement === last || document.activeElement === node)) { event.preventDefault(); first.focus(); }
    }}
    onCancel={(event) => { event.preventDefault(); close.current?.(); }}
    onPointerDown={(event) => { pressedBackdrop.current = event.target === event.currentTarget; }}
    onClick={(event) => {
      const fromBackdrop = pressedBackdrop.current;
      pressedBackdrop.current = false;
      if (backdropClose && fromBackdrop && event.target === event.currentTarget) close.current?.();
    }}>
    {children}
  </dialog>;
}
