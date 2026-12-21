// lib/asrarChat/links.js — Liens cliquables dans les messages (logique PURE,
// testée). Repère les adresses http(s):// et www., sans la ponctuation qui
// les suit dans une phrase ; seules les adresses web sont rendues cliquables
// (jamais javascript:, data:, etc.).

const URL_RE = /\b(?:https?:\/\/|www\.)[^\s<>"]+/gi;
const TRAILING = /[.,;:!?'"»”’…]+$/;
const OWN_HOSTS = ['asrarpro.com', 'www.asrarpro.com'];

function trimUrl(raw) {
  let url = raw;
  for (;;) {
    const before = url;
    url = url.replace(TRAILING, '');
    // Parenthèse fermante finale sans ouvrante : elle appartient à la phrase.
    if (url.endsWith(')') && (url.match(/\(/g) || []).length < (url.match(/\)/g) || []).length) url = url.slice(0, -1);
    if (url === before) return url;
  }
}

/**
 * @param {string} text
 * @returns {Array<{ text: string, href?: string }>} morceaux de texte, liens avec `href`
 */
export function linkParts(text) {
  const source = String(text == null ? '' : text);
  const parts = [];
  let pos = 0;
  for (const match of source.matchAll(URL_RE)) {
    const url = trimUrl(match[0]);
    if (!url || /^www\.$/i.test(url)) continue;
    const href = /^www\./i.test(url) ? 'https://' + url : url;
    let parsed;
    try { parsed = new URL(href); } catch { continue; }
    if (!/^https?:$/.test(parsed.protocol) || !parsed.hostname.includes('.')) continue;
    const start = match.index;
    if (start > pos) parts.push({ text: source.slice(pos, start) });
    parts.push({ text: url, href: parsed.href });
    pos = start + url.length;
  }
  if (pos < source.length || !parts.length) parts.push({ text: source.slice(pos) });
  return parts;
}

/**
 * Lien interne vers l'application (asrarpro.com ou l'origine courante) :
 * renvoie le chemin + paramètres, sinon null.
 * @param {string} href
 * @param {string} [origin] origine courante (window.location.origin)
 */
export function internalPath(href, origin) {
  let url;
  try { url = new URL(href); } catch { return null; }
  let own = OWN_HOSTS.includes(url.hostname.toLowerCase());
  if (!own && origin) { try { own = new URL(origin).host === url.host; } catch { /* origine invalide */ } }
  return own ? url.pathname + url.search + url.hash : null;
}
