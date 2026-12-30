// lib/asrarChat/shareFile.js — Fichier joint à un partage hors de
// l'application, dans un format que tout le monde sait ouvrir.
//
// Les vocaux d'Asrar Chat sont enregistrés en WebM/Opus : WhatsApp,
// Facebook… les reçoivent comme un fichier « BIN » illisible (retour du
// 30/12/2026). Ils sont donc convertis en MP3 sur l'appareil (mono, 22 kHz,
// 64 kbit/s : ~0,5 Mo par minute, largement suffisant pour la voix). Les
// photos WebP deviennent des JPEG.

const MP3_RATE = 22050;
const MP3_KBPS = 64;
const FRAME = 1152; // échantillons par trame MP3
const BLOCK = FRAME * 32;

/** Échantillons flottants [-1, 1] → entiers 16 bits (bornés). */
export function floatTo16(src, dst = new Int16Array(src.length)) {
  for (let i = 0; i < src.length; i++) {
    const s = Math.max(-1, Math.min(1, src[i] || 0));
    dst[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
  }
  return dst;
}

const pause = () => new Promise((r) => setTimeout(r, 0));

/**
 * Encode un signal mono en MP3, par blocs, en rendant la main entre deux
 * blocs (l'écran reste fluide). `onProgress` reçoit 0 → 1.
 * @param {Float32Array} pcm
 * @param {number} sampleRate
 * @param {{ kbps?: number, onProgress?: (f: number) => void }} [opts]
 * @returns {Promise<Uint8Array[]>} trames MP3
 */
export async function encodeMp3(pcm, sampleRate, opts = {}) {
  const { Mp3Encoder } = await import('@breezystack/lamejs');
  const enc = new Mp3Encoder(1, sampleRate, opts.kbps || MP3_KBPS);
  const chunk = new Int16Array(BLOCK);
  /** @type {Uint8Array[]} */
  const out = [];
  for (let i = 0; i < pcm.length; i += BLOCK) {
    const part = pcm.subarray(i, Math.min(i + BLOCK, pcm.length));
    const data = enc.encodeBuffer(floatTo16(part, chunk.subarray(0, part.length)));
    if (data.length) out.push(new Uint8Array(data));
    opts.onProgress?.(Math.min(1, (i + part.length) / pcm.length));
    await pause();
  }
  const end = enc.flush();
  if (end.length) out.push(new Uint8Array(end));
  return out;
}

/** Décode un fichier audio puis le ramène en mono à `rate` Hz. */
async function decodeMono(blob, rate) {
  const w = /** @type {any} */ (window);
  const Ctx = w.AudioContext || w.webkitAudioContext;
  if (!Ctx || !w.OfflineAudioContext) throw new Error('audio');
  const ctx = new Ctx();
  /** @type {AudioBuffer} */
  let buf;
  try {
    const bytes = await blob.arrayBuffer();
    buf = await new Promise((resolve, reject) => {
      const p = ctx.decodeAudioData(bytes, resolve, reject);
      if (p && p.then) p.then(resolve, reject);
    });
  } finally { ctx.close?.().catch?.(() => {}); }
  const off = new w.OfflineAudioContext(1, Math.max(1, Math.ceil(buf.duration * rate)), rate);
  const src = off.createBufferSource();
  src.buffer = buf;
  src.connect(off.destination);
  src.start();
  const mono = await off.startRendering();
  return mono.getChannelData(0);
}

/**
 * Vocal (WebM/Opus, M4A…) → MP3 lisible partout.
 * @param {Blob} blob
 * @param {(f: number) => void} [onProgress]
 */
export async function audioToMp3(blob, onProgress) {
  const pcm = await decodeMono(blob, MP3_RATE);
  const frames = await encodeMp3(pcm, MP3_RATE, { onProgress });
  return new Blob(/** @type {BlobPart[]} */ (frames), { type: 'audio/mpeg' });
}

/** Photo WebP (ou autre format peu reconnu) → JPEG. */
export async function imageToJpeg(blob) {
  const bmp = await createImageBitmap(blob);
  const canvas = document.createElement('canvas');
  canvas.width = bmp.width;
  canvas.height = bmp.height;
  const g = canvas.getContext('2d');
  if (!g) throw new Error('canvas');
  g.fillStyle = '#fff';
  g.fillRect(0, 0, bmp.width, bmp.height);
  g.drawImage(bmp, 0, 0);
  bmp.close?.();
  const out = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.9));
  if (!out) throw new Error('jpeg');
  return /** @type {Blob} */ (out);
}

/** Faut-il convertir cette photo ? (JPEG, PNG et GIF passent partout) */
export function needsJpeg(type) {
  return !/^image\/(jpe?g|png|gif)$/i.test(String(type || ''));
}
