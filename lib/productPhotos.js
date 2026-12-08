// Règle unique des photos d'un produit de boutique : 1 photo obligatoire,
// 5 au maximum. La première est la photo principale (couverture). Partagée
// par le formulaire (app/boutique/ProductForm.js) et l'API (pages/api/shop.js).

export const MIN_PHOTOS = 1;
export const MAX_PHOTOS = 5;

/**
 * Vérifie le nombre de photos. Renvoie null si valable, sinon le message.
 * @param {number} count
 */
export function photoCountError(count) {
  if (!Number.isFinite(count) || count < MIN_PHOTOS) return 'Ajoutez au moins 1 photo du produit.';
  if (count > MAX_PHOTOS) return `${MAX_PHOTOS} photos au maximum.`;
  return null;
}

/**
 * Place la photo `index` en tête : elle devient la principale.
 * @template T
 * @param {T[]} photos
 * @param {number} index
 * @returns {T[]}
 */
export function makeMainPhoto(photos, index) {
  if (index <= 0 || index >= photos.length) return photos;
  return [photos[index], ...photos.slice(0, index), ...photos.slice(index + 1)];
}

/**
 * Prix saisi → chiffres seuls (sans espaces ni lettres), 9 chiffres max.
 * @param {unknown} value
 */
export function priceDigits(value) {
  return String(value ?? '').replace(/\D/g, '').replace(/^0+/, '').slice(0, 9);
}

/**
 * Affichage du prix avec séparateur de milliers : 25000 → « 25 000 ».
 * @param {unknown} value
 */
export function formatPrice(value) {
  const digits = priceDigits(value);
  return digits.replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
}
