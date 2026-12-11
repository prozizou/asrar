import { describe, expect, it } from 'vitest';
import { rippleGeometry } from './motion';

describe('Onde au toucher', () => {
  const rect = { left: 100, top: 50, width: 200, height: 40 };
  it('part du point touché et couvre le coin le plus éloigné', () => {
    expect(rippleGeometry(rect, 110, 60)).toEqual({ x: 10, y: 10, size: Math.ceil(2 * Math.hypot(190, 30)) });
  });
  it('clavier (pas de coordonnées) : depuis le centre', () => {
    expect(rippleGeometry(rect, 0, 0)).toEqual({ x: 100, y: 20, size: Math.ceil(2 * Math.hypot(100, 20)) });
  });
  it('point hors de l’élément ramené au bord', () => {
    expect(rippleGeometry(rect, 500, 0.5).x).toBe(200);
  });
});
