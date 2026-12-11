'use client';
// Onde au toucher (« ripple » Material 3) sur les boutons, onglets, éléments
// de menu et cartes cliquables, posée par un seul écouteur global. Rien sur
// les champs de saisie ni avec « réduire les animations ».
import { useEffect } from 'react';
import { rippleGeometry } from '@/lib/motion';

const TARGETS = [
  'button:not(:disabled)', '[role="button"]', '[role="menuitem"]', '[role="tab"]', '[role="radio"]',
  'a.menu-item', 'a.mode-card', 'a.family-row', '.drawer-row', '.popup-item', 'a.ac-btn', 'a.btn',
].join(',');
const SKIP = 'input, textarea, select, [contenteditable="true"], [data-no-ripple], .ac-voice-wave';

export default function MotionRipple() {
  useEffect(() => {
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)');
    const onDown = (e) => {
      if (reduce?.matches || e.button > 0) return;
      const target = e.target instanceof Element ? e.target : null;
      if (!target || target.closest(SKIP)) return;
      const el = target.closest(TARGETS);
      if (!el || el.closest('[data-no-ripple]')) return;
      const rect = el.getBoundingClientRect();
      if (rect.width < 8 || rect.height < 8) return;
      if (getComputedStyle(el).position === 'static') el.style.position = 'relative';
      const host = document.createElement('span');
      host.className = 'motion-ripple-host';
      host.setAttribute('aria-hidden', 'true');
      const wave = document.createElement('span');
      wave.className = 'motion-ripple';
      const g = rippleGeometry(rect, e.clientX, e.clientY);
      Object.assign(wave.style, { left: g.x + 'px', top: g.y + 'px', width: g.size + 'px', height: g.size + 'px' });
      host.appendChild(wave);
      el.appendChild(host);
      const release = () => {
        wave.classList.add('out');
        setTimeout(() => host.remove(), 500);
        window.removeEventListener('pointerup', release);
        window.removeEventListener('pointercancel', release);
      };
      window.addEventListener('pointerup', release);
      window.addEventListener('pointercancel', release);
    };
    document.addEventListener('pointerdown', onDown, { capture: true, passive: true });
    return () => document.removeEventListener('pointerdown', onDown, { capture: true });
  }, []);
  return null;
}
