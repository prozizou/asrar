// lib/asrarChat/shareMessage.js — Partage d'un message Asrar Chat hors de
// l'application (WhatsApp, Facebook, Telegram, X, autres applications) :
// texte d'accompagnement, nom du fichier joint et lien vers ASRAR PRO.
// Logique PURE (testée dans tests/asrar-chat-share.test.js).

/** Le message peut-il sortir de l'application ? (ni sondage, ni publication, ni sticker) */
export function canShareOut(m) {
  if (!m || m.deleted || m.poll || m.post || m.postId || m.sticker) return false;
  return !!(m.text || m.media);
}

/** Genre du contenu : texte, audio, image, vidéo ou document. */
export function shareKind(m) {
  const k = m?.media?.kind;
  if (!k) return 'text';
  return k === 'audio' || k === 'image' || k === 'video' ? k : 'document';
}

const HEAD = {
  audio: '🎙️ Message vocal partagé depuis ASRAR PRO',
  image: '📷 Photo partagée depuis ASRAR PRO',
  video: '🎬 Vidéo partagée depuis ASRAR PRO',
};

/** Ligne du lien : invitation au groupe, sinon découverte de l'application. */
export function linkLine(url, groupTitle) {
  if (!groupTitle) return `👉 Découvrez ASRAR PRO : ${url}`;
  // Groupe qui porte déjà le nom de l'application : pas de « ASRAR PRO » répété.
  if (/asrar\s*pro/i.test(groupTitle)) return `👉 Rejoignez le groupe « ${groupTitle} » : ${url}`;
  return `👉 Rejoignez « ${groupTitle} » sur ASRAR PRO : ${url}`;
}

/**
 * Texte qui accompagne le partage, sans le lien (`body`) et avec (`full`).
 * @param {any} m message ({ text, media })
 * @param {string} url lien vers ASRAR PRO
 * @param {string} [groupTitle] nom du groupe quand le lien est une invitation
 */
export function shareText(m, url, groupTitle = '') {
  const kind = shareKind(m);
  const text = String(m?.text || '').trim().slice(0, 1500);
  const lines = [];
  if (kind === 'document') lines.push(`📄 « ${String(m.media.name || 'Document')} » partagé depuis ASRAR PRO`);
  else if (kind !== 'text') lines.push(HEAD[kind]);
  if (text) lines.push(kind === 'text' ? text : `« ${text} »`);
  const body = lines.join('\n');
  const tail = kind === 'text' ? '— Partagé depuis ASRAR PRO\n' + linkLine(url, groupTitle) : linkLine(url, groupTitle);
  return { body, full: body + '\n\n' + tail };
}

/**
 * Nom du fichier joint. Les vocaux sont convertis en MP3 et les photos WebP
 * en JPEG (lib/asrarChat/shareFile.js) : formats que tout le monde ouvre.
 */
export function shareFileName(m) {
  const media = m?.media || {};
  const kind = shareKind(m);
  const fromName = /\.([A-Za-z0-9]{1,6})$/.exec(String(media.name || ''))?.[1];
  let ext = String(media.fmt || fromName || '').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 6);
  if (kind === 'audio') ext = 'mp3';
  if (kind === 'image' && !/^(jpe?g|png|gif)$/.test(ext)) ext = 'jpg';
  if (kind === 'document') {
    const name = String(media.name || '').replace(/[\\/:*?"<>|]+/g, '_').trim();
    if (name) return /\.[A-Za-z0-9]{1,6}$/.test(name) ? name : `${name}.${ext || 'pdf'}`;
    return `Document ASRAR PRO.${ext || 'pdf'}`;
  }
  const label = kind === 'audio' ? 'Vocal ASRAR PRO' : kind === 'image' ? 'Photo ASRAR PRO' : 'Vidéo ASRAR PRO';
  return `${label}.${ext || 'mp4'}`;
}

const MIME = { mp3: 'audio/mpeg', ogg: 'audio/ogg', m4a: 'audio/mp4', aac: 'audio/aac', wav: 'audio/wav',
  jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', gif: 'image/gif', mp4: 'video/mp4', webm: 'video/webm', mov: 'video/quicktime',
  pdf: 'application/pdf', txt: 'text/plain' };

/** Type MIME du fichier joint, d'après son nom (sinon celui du téléchargement). */
export function shareFileType(name, fallback = '') {
  const ext = /\.([A-Za-z0-9]{1,6})$/.exec(name)?.[1]?.toLowerCase() || '';
  return MIME[ext] || fallback || 'application/octet-stream';
}
