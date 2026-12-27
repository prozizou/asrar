// lib/socialShare.js — Liens de partage vers les réseaux sociaux (logique
// PURE) : WhatsApp, Facebook, Telegram, X. `text` accompagne le lien quand le
// réseau l'accepte (Facebook ne prend que l'adresse, l'aperçu vient de la page).
/**
 * @param {string} url lien partagé
 * @param {string} text message d'accompagnement
 * @returns {Array<{ id: string, label: string, href: string }>}
 */
export function socialShareLinks(url, text) {
  const e = encodeURIComponent;
  return [
    { id: 'whatsapp', label: 'WhatsApp', href: `https://api.whatsapp.com/send?text=${e(text + ' : ' + url)}` },
    { id: 'facebook', label: 'Facebook', href: `https://www.facebook.com/sharer/sharer.php?u=${e(url)}` },
    { id: 'telegram', label: 'Telegram', href: `https://t.me/share/url?url=${e(url)}&text=${e(text)}` },
    { id: 'x', label: 'X (Twitter)', href: `https://twitter.com/intent/tweet?text=${e(text)}&url=${e(url)}` },
  ];
}
