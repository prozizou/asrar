// lib/motion.js — Calculs purs du « motion » (testés).

/**
 * Onde au toucher : centre au point touché (relatif à l'élément) et diamètre
 * qui couvre l'élément jusqu'à son coin le plus éloigné.
 */
export function rippleGeometry(rect, clientX, clientY) {
  const inside = Number.isFinite(clientX) && Number.isFinite(clientY) && (clientX || clientY);
  const x = inside ? Math.min(Math.max(clientX - rect.left, 0), rect.width) : rect.width / 2;
  const y = inside ? Math.min(Math.max(clientY - rect.top, 0), rect.height) : rect.height / 2;
  const dx = Math.max(x, rect.width - x);
  const dy = Math.max(y, rect.height - y);
  return { x, y, size: Math.ceil(2 * Math.hypot(dx, dy)) };
}
