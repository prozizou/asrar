'use client';
// Fichiers légers AVANT l'envoi vers Cloudinary (stockage et téléchargements
// réduits) :
//   • images → WebP (JPEG si le navigateur ne sait pas écrire le WebP),
//     plus grand côté limité à IMAGE_MAX_SIDE ; l'original est gardé si la
//     version compressée n'est pas plus légère, et pour les GIF (animés),
//     SVG ou images illisibles par le navigateur (HEIC hors Safari) ;
//   • vocaux → Opus mono à débit « voix » (VOICE_BITRATE), voir Composer.

export const IMAGE_MAX_SIDE = 2048;
export const IMAGE_QUALITY = 0.8;
/** Débit Opus des vocaux : voix claire, ≈ 180 Ko par minute. */
export const VOICE_BITRATE = 24_000;
/** Contraintes du micro : mono, nettoyé (moins de bruit = moins d'octets). */
export const VOICE_CONSTRAINTS = { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true };

/** Dimensions réduites (plus grand côté ≤ max), proportions conservées. */
export function fitSize(w, h, max = IMAGE_MAX_SIDE) {
  if (!(w > 0) || !(h > 0)) return null;
  const k = Math.min(1, max / Math.max(w, h));
  return { w: Math.max(1, Math.round(w * k)), h: Math.max(1, Math.round(h * k)) };
}

/** « photo.HEIC » → « photo.webp ». */
export function renamed(name, ext) {
  const base = String(name || 'image').replace(/\.[a-z0-9]{2,5}$/i, '') || 'image';
  return `${base}.${ext}`;
}

/** Image compressible dans le navigateur (pas d'animation ni de vectoriel). */
export function compressible(file) {
  const type = String(file?.type || '').toLowerCase();
  return type.startsWith('image/') && !['image/gif', 'image/svg+xml'].includes(type);
}

async function decode(file) {
  if (typeof createImageBitmap === 'function') {
    try { return await createImageBitmap(file, { imageOrientation: 'from-image' }); } catch { /* repli <img> */ }
  }
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    return img;
  } finally {
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  }
}

const toBlob = (canvas, type, q) => new Promise((resolve) => canvas.toBlob(resolve, type, q));

/**
 * Image compressée (File WebP/JPEG + dimensions) ou l'original si la
 * compression n'apporte rien ou échoue.
 * @returns {Promise<{ file: File|Blob, w?: number, h?: number }>}
 */
export async function compressImage(file, { maxSide = IMAGE_MAX_SIDE, quality = IMAGE_QUALITY } = {}) {
  if (!compressible(file) || typeof document === 'undefined') return { file };
  /** @type {any} */
  let source;
  try { source = await decode(file); } catch { return { file }; }
  const w0 = source.naturalWidth || source.width;
  const h0 = source.naturalHeight || source.height;
  const size = fitSize(w0, h0, maxSide);
  if (!size) return { file };
  try {
    const canvas = document.createElement('canvas');
    canvas.width = size.w; canvas.height = size.h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return { file };
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(source, 0, 0, size.w, size.h);
    let blob = await toBlob(canvas, 'image/webp', quality);
    let ext = 'webp';
    // Navigateur sans encodeur WebP : il renvoie du PNG → JPEG à la place.
    if (!blob || blob.type !== 'image/webp') { blob = await toBlob(canvas, 'image/jpeg', quality); ext = 'jpg'; }
    if (!blob || blob.size >= file.size) return { file, w: w0, h: h0 };
    const name = renamed(file instanceof File ? file.name : 'image', ext);
    return { file: new File([blob], name, { type: blob.type }), ...size };
  } catch {
    return { file };
  } finally {
    source.close?.();
  }
}
