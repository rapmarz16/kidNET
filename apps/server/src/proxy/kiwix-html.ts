import { decodeEntities, escapeAscii, tagsOf } from '../html.js';

export const BLOCKED_LINK_PATH = '/kiwix/external-blocked';

/** Attributes that take the reader somewhere. Pictures and scripts are left to the page's CSP. */
const NAVIGATION: Readonly<Record<string, readonly string[]>> = {
  a: ['href', 'xlink:href'],
  area: ['href'],
  form: ['action'],
  button: ['formaction'],
  input: ['formaction'],
  iframe: ['src'],
  frame: ['src'],
};
const LOCAL_SCHEMES = /^(?:javascript|data|blob|about):/i;

/** A URL as the browser will read it: decoded, trimmed and without line breaks. */
export function readUrl(attribute: string): string {
  return (
    decodeEntities(attribute)
      .replace(/[\t\n\r]/g, '')
      // eslint-disable-next-line no-control-regex
      .replace(/^[\x00-\x20]+|[\x00-\x20]+$/g, '')
  );
}

/** True for anything with its own scheme or host, such as `https:`, `mailto:` or `//example.org`. */
export function isExternalUrl(url: string): boolean {
  if (/^[\\/]{2}/.test(url)) return true;
  return /^[a-z][a-z0-9+.-]*:/i.test(url) && !LOCAL_SCHEMES.test(url);
}

/** Moves a kiwix-serve path under `/kiwix`, or returns `null` when it is not one of kiwix's own. */
export function toPublicPath(path: string, basePath: string): string | null {
  const local = basePath !== '' && path.startsWith(`${basePath}/`) ? path.slice(basePath.length) : path;
  return /^\/(?:content|search)(?=[/?#]|$)/.test(local) ? `/kiwix${local}` : null;
}

export function topBar(title: string): string {
  const link = 'color:#fff;text-decoration:none;padding:6px 12px;border-radius:999px;background:#2f5fc4';
  return (
    '<div id="kidnet-top-bar" role="navigation" aria-label="KidNet" dir="ltr" style="all:initial;' +
    'position:sticky;top:0;left:0;z-index:2147483647;display:flex;flex-wrap:wrap;gap:8px;' +
    'align-items:center;padding:8px 12px;background:#1f3f8a;color:#fff;font:600 16px/1.4 system-ui,sans-serif">' +
    `<a href="/" target="_top" style="${link}">KidNet Home</a>` +
    `<a href="/wing/learn" target="_top" style="${link}">Back to Learn Wing</a>` +
    `<span style="margin-left:4px">${escapeAscii(title)}</span></div>`
  );
}

export interface RewriteOptions {
  zimId: string;
  title: string;
  /** Path that kiwix-serve itself is mounted on, usually empty. */
  basePath: string;
}

/**
 * Adds the KidNet bar to an article and points links to the outside at a calm notice. Everything
 * added is ASCII, so this also works on text decoded as latin1, whatever its real encoding.
 */
export function rewriteArticle(html: string, { zimId, title, basePath }: RewriteOptions): string {
  const blocked = `${BLOCKED_LINK_PATH}?from=${encodeURIComponent(zimId)}`;
  const edits: Array<{ start: number; end: number; text: string }> = [];
  let afterHead = 0;
  let body: number | null = null;

  for (const tag of tagsOf(html)) {
    if (body === null && !tag.isClosing && tag.name === 'body') body = tag.end;
    if (body === null && ((tag.name === 'html' && !tag.isClosing) || (tag.name === 'head' && tag.isClosing))) {
      afterHead = tag.end;
    }
    if (tag.isClosing) continue;
    const isRefresh =
      tag.name === 'meta' &&
      tag.attributes.some((a) => a.name === 'http-equiv' && readUrl(a.value).toLowerCase() === 'refresh');

    // Browsers use the first of a repeated attribute.
    const seen = new Set<string>();
    for (const { name, value, start, end } of tag.attributes) {
      if (seen.has(name)) continue;
      seen.add(name);
      if (isRefresh && name === 'content') {
        const match = /^([\d.\s]*[;,]?\s*(?:url\s*=)?\s*["']?)(.*?)["']?$/is.exec(readUrl(value));
        if (match) {
          const target = match[2]!;
          const local = toPublicPath(target, basePath);
          if (isExternalUrl(target)) edits.push({ start, end, text: `0;url=${blocked}` });
          else if (local) edits.push({ start, end, text: `0;url=${local}` });
        }
        continue;
      }
      const url = readUrl(value);
      if (tag.name === 'base' && name === 'href') {
        // An outside base would send every relative link away. Without it they stay here.
        const local = toPublicPath(value.trim(), basePath);
        if (isExternalUrl(url)) edits.push({ start, end, text: '' });
        else if (local) edits.push({ start, end, text: local });
      } else if (NAVIGATION[tag.name]?.includes(name)) {
        // Taken from the value as written, so that names in any encoding stay as they are.
        const local = toPublicPath(value.trim(), basePath);
        if (isExternalUrl(url)) edits.push({ start, end, text: blocked });
        else if (local) edits.push({ start, end, text: local });
      }
    }
  }

  edits.push({ start: body ?? afterHead, end: body ?? afterHead, text: topBar(title) });
  edits.sort((a, b) => a.start - b.start);
  let out = '';
  let position = 0;
  for (const { start, end, text } of edits) {
    out += html.slice(position, start) + text;
    position = end;
  }
  return out + html.slice(position);
}
