import { describe, expect, it, vi } from 'vitest';
import { displaySurface } from '../lib/inFeedAds';

vi.mock('next/navigation', () => ({ redirect: (url) => { throw Object.assign(new Error('REDIRECT'), { url }); } }));

async function rootRedirect(searchParams) {
  const { default: Root } = await import('../app/page.tsx');
  try { await Root({ searchParams: Promise.resolve(searchParams) }); } catch (e) { return e.url; }
  throw new Error('pas de redirection');
}

describe('Accueil : le menu, le Marché sur /marche', () => {
  it('/ ouvre le menu et garde les paramètres (parrainage…)', async () => {
    expect(await rootRedirect({})).toBe('/menu');
    expect(await rootRedirect({ r: 'ABC' })).toBe('/menu?r=ABC');
  });
  it('les anciens liens produit et boutique ouvrent le Marché', async () => {
    expect(await rootRedirect({ item: 'p1', cat: 'x' })).toBe('/marche?item=p1&cat=x');
    expect(await rootRedirect({ shop: 'v1' })).toBe('/marche?shop=v1');
  });
  it('la bannière du Marché suit sa nouvelle adresse', () => {
    expect(displaySurface('/marche')).toBe('home');
    expect(displaySurface('/menu')).toBe('menu');
  });
});
