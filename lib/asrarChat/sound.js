'use client';
// lib/asrarChat/sound.js — Bip d'Asrar Chat quand un message arrive alors que
// l'application est ouverte (au premier plan). Application fermée ou en
// arrière-plan : la notification push a son propre son (système / canal
// Android « Asrar-chat »), d'où l'absence de bip si la page est masquée.
// Réglage « Son des messages » (Profil), mémorisé sur l'appareil.
import { playNotificationBeep } from '../notifSound';

const SOUND_KEY = 'ac-sound';
const MIN_GAP_MS = 1200; // rafale de messages : un seul bip
let lastAt = 0;

export function soundEnabled() {
  try { return localStorage.getItem(SOUND_KEY) !== 'off'; } catch { return true; }
}

export function setSoundEnabled(on) {
  try { localStorage.setItem(SOUND_KEY, on ? 'on' : 'off'); } catch { /* stockage indisponible */ }
}

/** Bip d'un message reçu ; deux bips pour une mention. */
export function ringBeep({ mention = false, force = false } = {}) {
  if (!force) {
    if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return false;
    if (!soundEnabled()) return false;
    if (Date.now() - lastAt < MIN_GAP_MS) return false;
  }
  lastAt = Date.now();
  playNotificationBeep();
  if (mention) setTimeout(playNotificationBeep, 220);
  return true;
}
