// Fichiers des discussions Asrar Chat gardés sur l'appareil, comme WhatsApp.
//
// • Application Android (APK avec les méthodes media* d'AsrarNativePlugin) :
//   dossier du téléphone Android/media/com.Asrar/Asrar Pro/ —
//   « Asrar Pro Audio » (vocaux, cachés de la galerie), « Asrar Pro Images »
//   (visibles dans la galerie), « Asrar Pro Documents » (PDF, Word…).
// • Navigateur, ou APK plus ancien : cache du navigateur (webMediaCache.js).
//
// Un fichier est rangé après son premier téléchargement, puis relu depuis
// l'appareil (même hors connexion). Clé = identifiant du message : un fichier
// envoyé n'est jamais modifié. Toutes les fonctions échouent en silence.
import { nativePlugin, isUnimplemented, toBase64 } from '../nativeFiles';
import { readCached, saveCached, deleteCached } from './webMediaCache';

export const FOLDERS = Object.freeze({ audio: 'Asrar Pro Audio', image: 'Asrar Pro Images', file: 'Asrar Pro Documents' });
const PREFIX = { audio: 'AUD', image: 'IMG', file: 'DOC' };

const EXT_MIME = {
  webm: 'audio/webm', ogg: 'audio/ogg', opus: 'audio/ogg', m4a: 'audio/mp4', aac: 'audio/aac', mp3: 'audio/mpeg', wav: 'audio/wav',
  jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', gif: 'image/gif', heic: 'image/heic',
  pdf: 'application/pdf', doc: 'application/msword', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xls: 'application/vnd.ms-excel', xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  ppt: 'application/vnd.ms-powerpoint', pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  txt: 'text/plain', zip: 'application/zip', mp4: 'video/mp4',
};

/** Rangement : audio, image ou document. */
export function mediaKind(media) {
  const k = media?.kind;
  return k === 'audio' || k === 'image' ? k : 'file';
}

/** Extension du fichier (format Cloudinary, sinon nom d'origine). */
export function mediaExt(media) {
  const fromName = /\.([A-Za-z0-9]{1,6})$/.exec(String(media?.name || ''))?.[1];
  const ext = String(media?.fmt || fromName || '').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 6);
  if (ext) return ext;
  return mediaKind(media) === 'audio' ? 'webm' : mediaKind(media) === 'image' ? 'jpg' : 'bin';
}

export function mediaMime(media) {
  return EXT_MIME[mediaExt(media)] || 'application/octet-stream';
}

/** Nom du fichier sur le téléphone : AUD-<id>.webm, IMG-<id>.jpg, DOC-<id>.pdf. */
export function mediaFileName(id, media) {
  const safe = String(id || '').replace(/[^A-Za-z0-9_-]+/g, '_').slice(0, 100);
  return `${PREFIX[mediaKind(media)]}-${safe}.${mediaExt(media)}`;
}

// ── Application Android ────────────────────────────────────────────────────
let nativeMissing = false; // APK sans les méthodes media* : cache navigateur

async function native() {
  if (nativeMissing) return null;
  const n = await nativePlugin();
  if (!n) nativeMissing = true;
  return n;
}

async function callNative(method, args) {
  const n = await native();
  if (!n) return { skipped: true };
  try {
    return { result: await n.plugin[method](args) };
  } catch (error) {
    if (isUnimplemented(error)) { nativeMissing = true; return { skipped: true }; }
    return { error };
  }
}

function blobFromBase64(data, type) {
  const bin = atob(data);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Blob([bytes], { type });
}

const where = (id, media) => ({ folder: FOLDERS[mediaKind(media)], name: mediaFileName(id, media) });

/** true : le fichier est rangé dans le dossier du téléphone (APK). */
export async function usesPhoneFolder() {
  return !!(await native()) && !nativeMissing;
}

/**
 * Fichier déjà sur l'appareil → { blob, duration?, peaks? }, sinon null.
 */
export async function readMedia(id, media) {
  const r = await callNative('mediaRead', where(id, media));
  if (!r.skipped) {
    if (r.result?.exists && r.result.data) {
      try { return { blob: blobFromBase64(r.result.data, mediaMime(media)) }; } catch { return null; }
    }
    if (r.result) return null;
  }
  return readCached(id);
}

/** Le fichier est-il déjà sur l'appareil ? (sans le lire) */
export async function hasMedia(id, media) {
  const r = await callNative('mediaRead', { ...where(id, media), withData: false });
  if (!r.skipped && r.result) return !!r.result.exists;
  return !!(await readCached(id));
}

/** Range un fichier téléchargé (meta : durée / forme d'onde d'un vocal). */
export async function saveMedia(id, media, blob, meta) {
  if (!blob || !blob.size) return;
  const r = await callNative('mediaWrite', { ...where(id, media), data: await toBase64(blob) });
  if (!r.skipped && !r.error) return;
  await saveCached(id, blob.type ? blob : new Blob([blob], { type: mediaMime(media) }), meta);
}

/** Oublie un fichier illisible (« Réessayer » le retélécharge). */
export async function forgetMedia(id, media) {
  await callNative('mediaDelete', where(id, media));
  await deleteCached(id);
}

/**
 * Ouvre un document rangé avec l'application du téléphone (lecteur PDF…).
 * false : pas d'application Android à jour, ou fichier absent.
 */
export async function openMedia(id, media) {
  const r = await callNative('mediaOpen', { ...where(id, media), mimeType: mediaMime(media) });
  return !r.skipped && !r.error;
}

/** Pour les tests. */
export function __resetNative() { nativeMissing = false; }
