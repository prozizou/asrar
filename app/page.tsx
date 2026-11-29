// Racine de l'application : le menu (tableau de bord) est l'écran d'accueil.
// Le Marché, longtemps page d'accueil, vit sur /marche : beaucoup de visiteurs
// s'arrêtaient au Marché sans ouvrir le menu.
//
// La redirection est faite côté serveur par next.config.mjs (redirects) ; cette
// page n'est qu'un filet de sécurité si elle venait à être servie.
//
// Liens déjà partagés : /?item=<produit> et /?shop=<boutique> (anciennes cibles
// des liens courts /s, des notifications et des favoris) sont renvoyés vers le
// Marché avec leurs paramètres ; tout le reste (ex. ?r= parrainage) va au menu.
import { redirect } from 'next/navigation';

type Params = Record<string, string | string[] | undefined>;

export default async function Root({ searchParams }: { searchParams: Promise<Params> }) {
  const params = await searchParams;
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params || {})) {
    for (const v of Array.isArray(value) ? value : value === undefined ? [] : [value]) query.append(key, v);
  }
  const market = query.has('item') || query.has('shop');
  const search = query.toString();
  redirect((market ? '/marche' : '/menu') + (search ? '?' + search : ''));
}
