import { request as httpRequest, type IncomingMessage } from 'node:http';
import { idSchema } from '@kidnet/shared';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { requireChild, type ChildAuth } from '../auth/guards.js';
import type { ContentItem } from '../content/store.js';
import type { AppContext } from '../context.js';
import { ApiError } from '../errors.js';
import { decodeEntities, escapeHtml } from '../html.js';
import { requirePermitted, requireTime } from './gate.js';
import { BLOCKED_LINK_PATH, readUrl, rewriteArticle, toPublicPath, topBar } from './kiwix-html.js';

/** Articles bring their own inline scripts and styles, but can only load from this server. */
export const KIWIX_CONTENT_SECURITY_POLICY = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline' 'unsafe-eval' blob:",
  "style-src 'self' 'unsafe-inline'",
  "connect-src 'self'",
  "img-src 'self' data: blob:",
  "media-src 'self' data: blob:",
  "font-src 'self' data:",
  "worker-src 'self' blob:",
  "object-src 'none'",
  "frame-ancestors 'self'",
  "base-uri 'self'",
  "form-action 'self'",
].join('; ');

const TIMEOUT_MS = 15_000;
const MAX_HTML_BYTES = 16 * 1024 * 1024;
const RESULTS_PER_LIBRARY = 10;
const RESULTS_PER_PAGE = 25;
const PARALLEL_SEARCHES = 4;

/** Only these cross the proxy. The cookie, hop-by-hop headers and anything unexpected do not. */
const REQUEST_HEADERS = ['accept', 'accept-language', 'range', 'if-range', 'if-none-match', 'if-modified-since'];
const RESPONSE_HEADERS = [
  'content-type', 'content-length', 'content-range', 'content-encoding', 'content-disposition',
  'accept-ranges', 'etag', 'last-modified',
];

/** kiwix-serve pages that list or reveal the whole library. */
const LIBRARY_PAGES = new Set(['', 'catalog', 'viewer', 'viewer_settings.js', 'random', 'raw', 'suggest', 'skin', 'nojs']);

const unavailable = (cause?: unknown) =>
  new ApiError(502, 'library_unavailable', 'The library is taking a nap. Try again soon', { cause });

/**
 * `/kiwix/*`: articles from the ZIM files this child may open. kiwix-serve itself has no idea who
 * is asking, so every request is checked here, and its own index and search pages never get out.
 */
export function registerKiwixRoutes(app: FastifyInstance, ctx: AppContext): void {
  const { content } = ctx;
  const upstream = new URL(ctx.config.kiwixUrl);
  const basePath = upstream.pathname.replace(/\/+$/, '');

  /** The ZIM's item if this child may read it now. Throws 403 otherwise, known or not. */
  const requireZim = (child: ChildAuth, zimId: string): ContentItem => {
    const items = content.forZim(zimId);
    if (items.length === 0) {
      requireTime(ctx, child.profileId, 'learn');
      throw new ApiError(403, 'global_disabled', 'This is not available on KidNet');
    }
    let denial: unknown;
    for (const item of items) {
      try {
        requireTime(ctx, child.profileId, item.wing);
        requirePermitted(ctx, child.profileId, item.id);
        return item;
      } catch (error) {
        denial ??= error;
      }
    }
    throw denial;
  };

  const readableZims = (child: ChildAuth): ContentItem[] => {
    const byZim = new Map<string, ContentItem>();
    for (const item of content.permitted(child.profileId)) {
      if (item.itemType !== 'zim_archive' || item.zimId === null || byZim.has(item.zimId)) continue;
      try {
        requireTime(ctx, child.profileId, item.wing);
        byZim.set(item.zimId, item);
      } catch (error) {
        if (!(error instanceof ApiError)) throw error;
      }
    }
    return [...byZim.values()];
  };

  /** Asks kiwix-serve for a path that is sent exactly as given. */
  const ask = (path: string, headers: Record<string, string> = {}): Promise<IncomingMessage> =>
    new Promise((resolve, reject) => {
      const outgoing = httpRequest(
        {
          hostname: upstream.hostname.replace(/^\[|\]$/g, ''),
          port: upstream.port || 80,
          path: basePath + path,
          headers: { ...headers, host: upstream.host, 'accept-encoding': 'identity' },
          timeout: TIMEOUT_MS,
        },
        resolve,
      );
      outgoing.on('timeout', () => outgoing.destroy(new Error('kiwix-serve did not answer in time')));
      outgoing.on('error', (error) => reject(unavailable(error)));
      outgoing.end();
    });

  /** The body as raw bytes, capped to prevent memory exhaustion on huge responses. */
  const readBytes = async (response: IncomingMessage): Promise<Buffer> => {
    const chunks: Buffer[] = [];
    let size = 0;
    try {
      for await (const chunk of response as AsyncIterable<Buffer>) {
        size += chunk.length;
        if (size > MAX_HTML_BYTES) throw new Error('the page is too large');
        chunks.push(chunk);
      }
    } catch (error) {
      response.destroy();
      throw unavailable(error);
    }
    return Buffer.concat(chunks);
  };

  /** Decodes an HTML buffer for rewriting. Single-byte & UTF-8 pass through byte-for-byte via latin1; UTF-16 is converted to UTF-8. */
  const decodeHtml = (raw: Buffer, contentType: string): { html: string; encoding: 'latin1' | 'utf8'; contentType: string } => {
    const charset = /\bcharset\s*=\s*["']?([^"';\s]+)/i.exec(contentType)?.[1]?.toLowerCase() ?? '';
    const isUtf16Le = charset === 'utf-16le' || (raw.length >= 2 && raw[0] === 0xff && raw[1] === 0xfe);
    const isUtf16Be = charset === 'utf-16be' || (raw.length >= 2 && raw[0] === 0xfe && raw[1] === 0xff);
    if (isUtf16Le || isUtf16Be || charset === 'utf-16') {
      let body = raw;
      if (isUtf16Be) {
        const start = raw.length >= 2 && raw[0] === 0xfe && raw[1] === 0xff ? 2 : 0;
        body = Buffer.from(raw.subarray(start));
        if (body.length % 2 === 1) body = body.subarray(0, body.length - 1);
        body.swap16();
      } else if (raw.length >= 2 && raw[0] === 0xff && raw[1] === 0xfe) {
        body = raw.subarray(2);
      }
      return { html: body.toString('utf16le'), encoding: 'utf8', contentType: 'text/html; charset=utf-8' };
    }
    return { html: raw.toString('latin1'), encoding: 'latin1', contentType };
  };

  const sendPage = (reply: FastifyReply, title: string, body: string) =>
    reply
      .header('content-security-policy', KIWIX_CONTENT_SECURITY_POLICY)
      .type('text/html; charset=utf-8')
      .send(page(title, body));

  // --- Articles --------------------------------------------------------------------

  const sendArticle = async (
    request: FastifyRequest,
    reply: FastifyReply,
    child: ChildAuth,
    item: ContentItem,
    path: string,
  ) => {
    const headers: Record<string, string> = {};
    for (const name of REQUEST_HEADERS) {
      const value = request.headers[name];
      if (typeof value === 'string') headers[name] = value;
    }
    let response = await ask(path, headers);
    const isHtml = () => /^\s*(?:text\/html|application\/xhtml\+xml)\b/i.test(response.headers['content-type'] ?? '');
    if (response.statusCode === 206 && isHtml()) {
      // Part of a page cannot be rewritten, so get all of it.
      response.destroy();
      response = await ask(path, { accept: '*/*' });
    }

    const status = response.statusCode ?? 502;
    if (
      (status === 301 || status === 302 || status === 303 || status === 307 || status === 308) &&
      response.headers.location
    ) {
      response.resume();
      return reply.redirect(redirectTarget(response.headers.location, path, child, item));
    }
    if (status !== 200 && status !== 206 && status !== 304) {
      response.resume();
      if (status >= 500) throw unavailable(new Error(`kiwix-serve answered ${status}`));
      // The original error page links to the search and to the library.
      throw new ApiError(status === 416 ? 416 : 404, 'article_not_found', 'That page is not in the library');
    }

    reply.header('content-security-policy', KIWIX_CONTENT_SECURITY_POLICY);
    if (status === 200 && isHtml()) {
      if ((response.headers['content-encoding'] ?? 'identity') !== 'identity') {
        response.destroy();
        throw unavailable(new Error('kiwix-serve compressed a page it was asked not to'));
      }
      const raw = await readBytes(response);
      // Reading counts as Learn Wing time, even if the portal is not there to say so.
      ctx.tracker.heartbeat(child.id, { wing: item.wing, itemId: item.id, active: true });
      const decoded = decodeHtml(raw, response.headers['content-type']!);
      const article = rewriteArticle(decoded.html, { zimId: item.zimId!, title: item.title, basePath });
      // The rules may change before the next visit, so pages are never cached.
      return reply.type(decoded.contentType).send(Buffer.from(article, decoded.encoding));
    }
    for (const name of RESPONSE_HEADERS) {
      const value = response.headers[name];
      if (typeof value === 'string') reply.header(name, value);
    }
    reply.code(status).header('cache-control', 'private, max-age=86400');
    if (status === 304) {
      response.resume();
      return reply.send();
    }
    // A video that the child has paused is not a stalled server; clean up if the client disconnects.
    response.setTimeout(0);
    request.raw.once('close', () => {
      if (!response.destroyed) response.destroy();
    });
    return reply.send(response);
  };

  const isZimPermitted = (child: ChildAuth, zimId: string): boolean => {
    try {
      requireZim(child, zimId);
      return true;
    } catch (error) {
      if (error instanceof ApiError) return false;
      throw error;
    }
  };

  const redirectTarget = (location: string, path: string, child: ChildAuth, item: ContentItem): string => {
    const blocked = `${BLOCKED_LINK_PATH}?from=${encodeURIComponent(item.zimId!)}`;
    // eslint-disable-next-line no-control-regex
    if (/[\x00-\x1f\x7f]/.test(location)) return blocked;
    if (!URL.canParse(location, upstream.origin + basePath + path)) return blocked;
    const target = new URL(location, upstream.origin + basePath + path);
    if (target.origin !== upstream.origin) return blocked;
    const local = toPublicPath(target.pathname, basePath);
    if (local === null || hasUnsafePath(local)) return blocked;
    if (local === '/kiwix/search') {
      const wanted = [...target.searchParams.getAll('books.name'), ...target.searchParams.getAll('content')].filter(Boolean);
      if (wanted.some((zimId) => !isZimPermitted(child, zimId))) return blocked;
      return local + target.search + target.hash;
    }
    const match = /^\/kiwix\/content\/([^/]+)(?:\/|$)/.exec(local);
    if (!match) return blocked;
    let targetZim: string;
    try {
      targetZim = decodeURIComponent(match[1]!);
    } catch {
      return blocked;
    }
    if (targetZim !== item.zimId && !isZimPermitted(child, targetZim)) return blocked;
    return local + target.search + target.hash;
  };

  // --- Search ----------------------------------------------------------------------

  interface SearchResult {
    href: string;
    title: string;
    snippet: string;
  }

  /** One library at a time, so that one without a search index, or in another language, cannot break the rest. */
  const searchZim = async (zimId: string, pattern: string, start: number, count: number) => {
    const query = new URLSearchParams({
      'books.name': zimId,
      pattern,
      start: String(start),
      pageLength: String(count),
    });
    const response = await ask(`/search?${query}`);
    const status = response.statusCode ?? 502;
    if (status !== 200) {
      response.resume();
      if (status >= 500) throw unavailable(new Error(`kiwix-serve answered ${status}`));
      return [];
    }
    if ((response.headers['content-encoding'] ?? 'identity') !== 'identity') {
      response.destroy();
      throw unavailable(new Error('kiwix-serve compressed a search page it was asked not to'));
    }
    const html = (await readBytes(response)).toString('utf8');
    const results: SearchResult[] = [];
    for (const match of html.matchAll(
      /<a\s[^>]*?href\s*=\s*["']([^"']*)["'][^>]*>([^]*?)<\/a>(?:\s*<cite>([^]*?)<\/cite>)?/gi,
    )) {
      const href = toPublicPath(readUrl(match[1]!), basePath);
      // Whatever kiwix-serve answered, only this library's articles are ever shown.
      if (!href?.startsWith(`/kiwix/content/${zimId}/`) || hasUnsafePath(href)) continue;
      results.push({ href, title: plainText(match[2]!), snippet: plainText(match[3] ?? '') });
    }
    return results.slice(0, count);
  };

  const sendSearch = async (reply: FastifyReply, child: ChildAuth, query: URLSearchParams) => {
    requireTime(ctx, child.profileId, 'learn');
    const pattern = (query.get('pattern') ?? '').trim().slice(0, 200);
    const wanted = [...new Set([...query.getAll('books.name'), ...query.getAll('content')])].filter(Boolean);
    const zims =
      wanted.length > 0
        ? wanted.map((zimId) => requireZim(child, idSchema.parse(zimId)))
        : readableZims(child);
    const single = zims.length === 1 ? zims[0]! : null;
    const start = Math.min(Math.max(Math.trunc(Number(query.get('start'))) || 0, 0), 10_000);
    const count = single ? RESULTS_PER_PAGE : RESULTS_PER_LIBRARY;
    const more = (zimId: string, from: number) =>
      `/kiwix/search?${escapeHtml(String(new URLSearchParams({ 'books.name': zimId, pattern, start: String(from) })))}`;

    const sections: string[] = [];
    if (pattern !== '') {
      for (let i = 0; i < zims.length; i += PARALLEL_SEARCHES) {
        const batch = zims.slice(i, i + PARALLEL_SEARCHES);
        const found = await Promise.all(
          batch.map((zim) => searchZim(zim.zimId!, pattern, single ? start : 0, count)),
        );
        found.forEach((results, index) => {
          const zim = batch[index]!;
          if (results.length === 0) return;
          const next = (single ? start : 0) + count;
          const items = results.map(
            ({ href, title, snippet }) =>
              `<li><a href="${escapeHtml(href)}">${escapeHtml(title)}</a>${snippet && `<p>${escapeHtml(snippet)}</p>`}</li>`,
          );
          sections.push(
            `<section><h2>${escapeHtml(zim.title)}</h2><ul>${items.join('')}</ul>` +
              (results.length === count ? `<p><a href="${more(zim.zimId!, next)}">More results</a></p>` : '') +
              '</section>',
          );
        });
      }
    }
    const books = wanted
      .map((zimId) => `<input type="hidden" name="books.name" value="${escapeHtml(zimId)}">`)
      .join('');
    const form =
      `<form action="/kiwix/search">${books}<input type="search" name="pattern" required maxlength="200" ` +
      `aria-label="Search the library" value="${escapeHtml(pattern)}"> <button>Search</button></form>`;
    const empty = pattern === '' ? 'What would you like to know?' : 'Nothing found. Try another word!';
    return sendPage(reply, 'Search the library', form + (sections.join('') || `<p>${empty}</p>`));
  };

  // --- Routing ---------------------------------------------------------------------

  const sendBlockedNotice = (reply: FastifyReply, child: ChildAuth, query: URLSearchParams) => {
    const from = readableZims(child).find((zim) => zim.zimId === query.get('from'));
    const back = from
      ? `<p><a href="/kiwix/content/${escapeHtml(from.zimId!)}/">Back to ${escapeHtml(from.title)}</a></p>`
      : '';
    return sendPage(
      reply,
      'Outside KidNet',
      `<p>That link lives outside KidNet — stay and explore here!</p>${back}`,
    );
  };

  const handle = async (request: FastifyRequest, reply: FastifyReply) => {
    const child = requireChild(ctx, request);
    // The raw URL, because article names may contain encoded slashes and question marks.
    const [pathname = '', ...rest] = request.raw.url!.split('?');
    const search = rest.length > 0 ? `?${rest.join('?')}` : '';
    // eslint-disable-next-line no-control-regex
    if (!pathname.startsWith('/kiwix') || pathname.startsWith('//') || hasUnsafePath(pathname) || /[\x00-\x20\x7f]/.test(search)) {
      throw new ApiError(400, 'unsafe_path', 'That path is not allowed');
    }
    const segments = pathname.split('/').slice(2);
    const query = new URLSearchParams(search);
    const [first = ''] = segments;

    if (segments.length <= 1 && first === 'search') return sendSearch(reply, child, query);
    if (pathname === BLOCKED_LINK_PATH) {
      requireTime(ctx, child.profileId, 'learn');
      return sendBlockedNotice(reply, child, query);
    }
    const inContent = first === 'content';
    const zimId = decodeURIComponent((inContent ? segments[1] : first) ?? '');
    if (LIBRARY_PAGES.has(inContent ? zimId && first : first)) {
      requireTime(ctx, child.profileId, 'learn');
      throw new ApiError(403, 'library_index_blocked', 'Open the library from the Learn Wing');
    }
    const item = requireZim(child, zimId);
    const article = segments.slice(inContent ? 2 : 1);
    if (article.length === 0) return reply.redirect(`/kiwix/content/${encodeURIComponent(zimId)}/${search}`);
    return sendArticle(request, reply, child, item, `/content/${encodeURIComponent(zimId)}/${article.join('/')}${search}`);
  };

  app.get('/kiwix', handle);
  app.get('/kiwix/*', handle);
}

/**
 * Rejects `.`, `..`, backslashes, null bytes and control characters — raw, percent-encoded, or
 * double-encoded — before anything is forwarded to kiwix-serve.
 */
function hasUnsafePath(path: string): boolean {
  // eslint-disable-next-line no-control-regex
  if (/[\x00-\x1f\x7f\\]/.test(path)) return true;
  try {
    return path.split('/').some((segment) => {
      let current = segment;
      for (let round = 0; round < 2; round++) {
        current = decodeURIComponent(current);
        // eslint-disable-next-line no-control-regex
        if (/[\x00-\x1f\x7f\\]/.test(current)) return true;
        const parts = current.split('/');
        if (parts.includes('.') || parts.includes('..')) return true;
      }
      return false;
    });
  } catch {
    return true; // Malformed encoding.
  }
}

const plainText = (html: string) => decodeEntities(html.replace(/<[^>]*>/g, '')).replace(/\s+/g, ' ').trim();

function page(title: string, body: string): string {
  return (
    `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${escapeHtml(title)}</title>` +
    '<meta name="viewport" content="width=device-width, initial-scale=1"><style>' +
    'body{margin:0;font:18px/1.6 system-ui,sans-serif;background:#f6f8ff;color:#1b2440}' +
    'main{max-width:42rem;margin:0 auto;padding:1rem}main a{color:#1f3f8a}ul{padding-left:1.2rem}li p{margin:0}' +
    'input,button{font:inherit;padding:.4rem .8rem}</style></head>' +
    `<body>${topBar('Library')}<main><h1>${escapeHtml(title)}</h1>${body}</main></body></html>`
  );
}
