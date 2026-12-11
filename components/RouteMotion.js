'use client';
// Fondu du contenu à chaque changement de page (motion Material 3, voir
// app/motion.css). Aucune remise à zéro des composants : on relance seulement
// l'animation CSS du conteneur.
import { useEffect, useRef } from 'react';
import { usePathname } from 'next/navigation';

export default function RouteMotion({ children }) {
  const pathname = usePathname();
  const ref = useRef(null);
  const first = useRef(true);
  useEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    if (first.current) { first.current = false; return undefined; }
    el.classList.remove('is-entering');
    void el.offsetWidth; // relance l'animation
    el.classList.add('is-entering');
    const done = () => el.classList.remove('is-entering');
    el.addEventListener('animationend', done, { once: true });
    return () => el.removeEventListener('animationend', done);
  }, [pathname]);
  return <div ref={ref} className="route-motion">{children}</div>;
}
