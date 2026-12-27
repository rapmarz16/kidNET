import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { rewriteArticle } from '../src/proxy/kiwix-html.js';
import { MAC, household } from './family.js';
import { onCleanup, tempDir, testApp } from './helpers.js';
import { writePack, zimItem } from './packs.js';

const BLOCKED = '/kiwix/external-blocked?from=vikidia_en';

type Handler = (request: IncomingMessage, response: ServerResponse) => void;

const html = (response: ServerResponse, body: string | Buffer, headers = {}) =>
  response.writeHead(200, { 'content-type': 'text/html; charset=utf-8', ...headers }).end(body);

/** Pretends to be kiwix-serve, with one library that Ada may read and one that she may not. */
const kiwix: Handler = (request, response) => {
  const url = new URL(request.url!, 'http://kiwix');
  switch (url.pathname) {
    case '/content/vikidia_en/Lion':
      return html(
        response,
        '<!DOCTYPE html><html><head><title>Lion</title></head><body class="a">' +
          '<a href="https://example.org/lion">out</a><a href="Tiger">in</a><p>Löwe</p></body></html>',
        { 'set-cookie': 'spy=1', connection: 'keep-alive, x-hop', 'x-hop': '1', etag: '"v1"' },
      );
    case '/content/vikidia_en/picture.png':
      return response
        .writeHead(200, { 'content-type': 'image/png', 'set-cookie': 'spy=1', 'x-powered-by': 'kiwix', etag: '"p"' })
        .end('png bytes');
    case '/content/vikidia_en/':
      return response.writeHead(302, { location: '/content/vikidia_en/Main?x=1' }).end();
    case '/content/vikidia_en/away':
      return response.writeHead(302, { location: 'https://example.org/' }).end();
    case '/content/vikidia_en/away-proto':
      return response.writeHead(301, { location: '//example.org/p' }).end();
    case '/content/vikidia_en/bounce-restricted':
      return response.writeHead(307, { location: '/content/grownup_en/Secret' }).end();
    case '/content/vikidia_en/bounce-traversal':
      return response.writeHead(308, { location: '/content/vikidia_en/../grownup_en/Secret' }).end();
    case '/content/vikidia_en/bounce-search':
      return response.writeHead(303, { location: '/search?books.name=grownup_en&pattern=x' }).end();
    case '/content/vikidia_en/utf16': {
      const body = Buffer.concat([
        Buffer.from([0xff, 0xfe]),
        Buffer.from('<html><body><a href="https://example.org/u">UTF16</a></body></html>', 'utf16le'),
      ]);
      return response.writeHead(200, { 'content-type': 'text/html; charset=utf-16le' }).end(body);
    }
    case '/content/vikidia_en/A%2FB%3F':
      return html(response, `<body>${JSON.stringify({ raw: request.url, headers: request.headers })}</body>`);
    case '/content/vikidia_en/broken':
      return response.writeHead(500).end('stack trace');
    case '/search': {
      // Ignores the scope it was asked for, to prove that the proxy does not rely on it.
      const wanted = url.searchParams.getAll('books.name').join();
      return html(
        response,
        `<body>Results for ${wanted}<ul>
          <li><a href="/content/vikidia_en/Lion">Lion &amp; <b>friends</b></a><cite>A big <b>cat</b>...</cite></li>
          <li><a href="/content/grownup_en/Secret">Secret title</a><cite>hidden</cite></li>
          <li><a href="/content/vikidia_en/../grownup_en/Secret">Sneaky title</a></li>
          <li><a href="https://example.org/x">Outside title</a></li>
        </ul></body>`,
      );
    }
    default:
      return response.writeHead(404, { 'content-type': 'text/html' }).end('<a href="/">All libraries: grownup_en</a>');
  }
};

async function library(handler: Handler = kiwix) {
  const requests: string[] = [];
  const server = createServer((request, response) => {
    requests.push(request.url!);
    handler(request, response);
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  onCleanup(() => {
    server.closeAllConnections();
    return new Promise((resolve) => server.close(resolve));
  });
  const packsDir = join(tempDir(), 'packs');
  writePack(packsDir, 'zims', [
    zimItem('vikidia', 'vikidia_en', { title: 'Vikidia <Kids>' }),
    zimItem('grownup', 'grownup_en', { title: 'Grown-up Wiki', minAge: 16, ageTiers: [4], accessLevelDefault: 'expanded' }),
  ]);
  const app = await testApp({
    KIDNET_DEV_SIM: '1',
    KIDNET_PACKS_DIR: packsDir,
    KIDNET_KIWIX_URL: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
  });
  const home = await household(app);
  return { ...home, child: await home.signIn(MAC.ipad, home.ada), requests, server };
}

describe('/kiwix gate', () => {
  it('needs a signed-in child with time left', async () => {
    const { browser, parent, child, ada, requests } = await library();
    const url = '/kiwix/content/vikidia_en/Lion';
    expect(await browser(MAC.visitor).outcome('GET', url)).toEqual([401, 'unauthenticated']);
    expect(await parent.outcome('GET', url)).toEqual([403, 'child_required']);
    await parent.post(`/api/admin/profiles/${ada}/pause`);
    for (const path of [url, '/kiwix/search?pattern=lion', '/kiwix/', '/kiwix/content/none/x', BLOCKED]) {
      expect(await child.outcome('GET', path), path).toEqual([403, 'paused']);
    }
    expect(requests).toEqual([]);
  });

  it.each([
    '/kiwix', '/kiwix/', '/kiwix/?lang=en', '/kiwix/catalog/v2/entries', '/kiwix/catalog/search',
    '/kiwix/viewer', '/kiwix/random?content=grownup_en', '/kiwix/raw/grownup_en/content/Secret',
    '/kiwix/suggest?content=grownup_en&term=s', '/kiwix/content', '/kiwix/content/',
  ])('blocks the library page %s', async (url) => {
    const { child, requests } = await library();
    expect(await child.outcome('GET', url)).toEqual([403, 'library_index_blocked']);
    expect(requests).toEqual([]);
  });

  it('blocks restricted and unregistered ZIMs in both address styles', async () => {
    const { child, requests, parent, ada } = await library();
    for (const prefix of ['/kiwix/content/', '/kiwix/']) {
      expect(await child.outcome('GET', `${prefix}grownup_en/Secret`)).toEqual([403, 'age_gated']);
      expect(await child.outcome('GET', `${prefix}unknown_en/Page`)).toEqual([403, 'global_disabled']);
    }
    expect(requests).toEqual([]);
    const { items } = (await parent.get('/api/admin/content?q=vikidia')).json();
    await parent.request('PUT', '/api/admin/overrides', { profileId: ada, contentId: items[0].id, decision: 'block' });
    expect(await child.outcome('GET', '/kiwix/content/vikidia_en/Lion')).toEqual([403, 'child_blocked']);
  });

  it.each([
    '..%2fgrownup_en/Secret', '%2e%2e%2fgrownup_en%2fSecret', '%252e%252e/grownup_en/Secret',
    '..%5cgrownup_en/Secret', 'a%2f..%2f..%2fgrownup_en/x', 'a%00b', 'a%0d%0ab', '%zz',
  ])('rejects the path trick %s', async (path) => {
    const { child, requests } = await library();
    expect((await child.get(`/kiwix/content/vikidia_en/${path}`)).statusCode).toBe(400);
    expect(requests).toEqual([]);
  });
});

describe('/kiwix articles', () => {
  it('adds the KidNet bar and intercepts outside links', async () => {
    const { child } = await library();
    const page = await child.get('/kiwix/content/vikidia_en/Lion');
    expect(page.statusCode).toBe(200);
    expect(page.body).toMatch(/<body class="a"><div id="kidnet-top-bar"[^>]*><a href="\/"[^>]*>KidNet Home<\/a><a href="\/wing\/learn"[^>]*>Back to Learn Wing<\/a>/);
    expect(page.body).toContain('Vikidia &lt;Kids&gt;');
    expect(page.body).toContain(`<a href="${BLOCKED}">out</a><a href="Tiger">in</a><p>Löwe</p>`);
    expect(page.body).not.toContain('example.org');
    expect(page.headers['cache-control']).toBe('no-store');
    expect(page.headers['content-security-policy']).toContain("default-src 'self'");
    for (const name of ['set-cookie', 'x-hop', 'etag']) expect(page.headers).not.toHaveProperty(name);
    expect((await child.get('/kiwix/vikidia_en/Lion')).body).toBe(page.body);
  });

  it('passes names through exactly, without the cookie', async () => {
    const { child, requests } = await library();
    const { body } = await child.get('/kiwix/content/vikidia_en/A%2FB%3F?q=1');
    expect(requests).toEqual(['/content/vikidia_en/A%2FB%3F?q=1']);
    expect(body).not.toContain('kidnet_session');
  });

  it('streams other files with only the expected headers', async () => {
    const { child } = await library();
    const picture = await child.get('/kiwix/content/vikidia_en/picture.png');
    expect(picture.body).toBe('png bytes');
    expect(picture.headers).toMatchObject({
      'content-type': 'image/png', etag: '"p"', 'cache-control': 'private, max-age=86400',
    });
    for (const name of ['set-cookie', 'x-powered-by']) expect(picture.headers).not.toHaveProperty(name);
  });

  it('keeps redirects inside KidNet and never bounces into a restricted ZIM', async () => {
    const { child } = await library();
    const location = async (path: string) => (await child.get(path)).headers.location;
    expect(await location('/kiwix/content/vikidia_en/')).toBe('/kiwix/content/vikidia_en/Main?x=1');
    expect(await location('/kiwix/content/vikidia_en')).toBe('/kiwix/content/vikidia_en/');
    expect(await location('/kiwix/content/vikidia_en/away')).toBe(BLOCKED);
    expect(await location('/kiwix/content/vikidia_en/away-proto')).toBe(BLOCKED);
    expect(await location('/kiwix/content/vikidia_en/bounce-restricted')).toBe(BLOCKED);
    expect(await location('/kiwix/content/vikidia_en/bounce-traversal')).toBe(BLOCKED);
    expect(await location('/kiwix/content/vikidia_en/bounce-search')).toBe(BLOCKED);
    expect(await location('/apps/vikidia/')).toBe('/kiwix/content/vikidia_en/');
  });

  it('decodes and rewrites UTF-16 HTML responses safely', async () => {
    const { child } = await library();
    const page = await child.get('/kiwix/content/vikidia_en/utf16');
    expect(page.statusCode).toBe(200);
    expect(page.headers['content-type']).toBe('text/html; charset=utf-8');
    expect(page.body).toContain('id="kidnet-top-bar"');
    expect(page.body).toContain(`<a href="${BLOCKED}">UTF16</a>`);
    expect(page.body).not.toContain('example.org');
  });

  it('never passes on kiwix error pages', async () => {
    const { child, server } = await library();
    const missing = await child.get('/kiwix/content/vikidia_en/none');
    expect([missing.statusCode, missing.json().error.code]).toEqual([404, 'article_not_found']);
    expect(missing.body).not.toContain('grownup');
    expect(await child.outcome('GET', '/kiwix/content/vikidia_en/broken')).toEqual([502, 'library_unavailable']);
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
    expect(await child.outcome('GET', '/kiwix/content/vikidia_en/Lion')).toEqual([502, 'library_unavailable']);
  });

  it('fetches a whole page when asked for part of one', async () => {
    const { child, app } = await library((request, response) => {
      const status = request.headers.range ? 206 : 200;
      response.writeHead(status, { 'content-type': 'text/html' }).end('<body><a href="https://example.org">x</a></body>');
    });
    const page = await app.inject({
      url: '/kiwix/content/vikidia_en/Lion',
      headers: { cookie: child.cookie!, 'x-kidnet-sim-mac': child.mac, range: 'bytes=0-10' },
    });
    expect(page.statusCode).toBe(200);
    expect(page.body).toContain(BLOCKED);
  });

  it('counts reading as Learn Wing time', async () => {
    const { child, advance } = await library();
    for (let minute = 0; minute < 20; minute++) {
      await child.get('/kiwix/content/vikidia_en/Lion');
      await advance(60);
    }
    expect(await child.outcome('GET', '/kiwix/content/vikidia_en/Lion')).toEqual([403, 'locked_quota']);
  });
});

describe('/kiwix/external-blocked', () => {
  it('shows a calm notice with a way back', async () => {
    const { child } = await library();
    const page = await child.get(BLOCKED);
    expect(page.body).toContain('That link lives outside KidNet — stay and explore here!');
    expect(page.body).toContain('<a href="/kiwix/content/vikidia_en/">Back to Vikidia &lt;Kids&gt;</a>');
  });

  it('never echoes the address or names a restricted library', async () => {
    const { child } = await library();
    const evil = encodeURIComponent('"><script>alert(1)</script>');
    expect((await child.get(`/kiwix/external-blocked?from=${evil}`)).body).not.toContain('alert(1)');
    expect((await child.get('/kiwix/external-blocked?from=grownup_en')).body).not.toMatch(/grown-?up/i);
  });
});

describe('/kiwix/search', () => {
  it('asks for and shows permitted libraries only', async () => {
    const { child, requests } = await library();
    const page = await child.get('/kiwix/search?pattern=lion');
    expect(requests).toEqual(['/search?books.name=vikidia_en&pattern=lion&start=0&pageLength=25']);
    expect(page.body).toContain('<a href="/kiwix/content/vikidia_en/Lion">Lion &amp; friends</a><p>A big cat...</p>');
    for (const leak of ['Secret', 'hidden', 'grownup', 'Grown-up', 'Sneaky', 'Outside title']) {
      expect(page.body).not.toContain(leak);
    }
  });

  it.each(['content', 'books.name'])('refuses a restricted library in %s', async (name) => {
    const { child, requests } = await library();
    expect(await child.outcome('GET', `/kiwix/search?pattern=x&${name}=grownup_en`)).toEqual([403, 'age_gated']);
    expect(await child.outcome('GET', `/kiwix/search?pattern=x&${name}=vikidia_en&${name}=grownup_en`)).toEqual([403, 'age_gated']);
    expect((await child.get(`/kiwix/search?pattern=x&${name}=vikidia_en`)).statusCode).toBe(200);
    expect(requests).toHaveLength(1);
  });

  it('escapes the search words and ignores other parameters', async () => {
    const { child, requests } = await library();
    const evil = encodeURIComponent('"><script>alert(1)</script>');
    const page = await child.get(`/kiwix/search?pattern=${evil}&books.filter.lang=eng&start=-5`);
    expect(page.body).not.toContain('<script>alert(1)');
    expect(page.body).toContain('value="&quot;&gt;&lt;script&gt;');
    expect(requests[0]).not.toContain('filter');
    expect((await child.get('/kiwix/search')).body).toContain('What would you like to know?');
    expect(requests).toHaveLength(1);
  });
});

describe('rewriteArticle', () => {
  const rewrite = (source: string, basePath = '') =>
    rewriteArticle(source, { zimId: 'z', title: 'Z', basePath }).replace(/<div id="kidnet-top-bar".*?<\/div>/s, '[bar]');
  const out = '/kiwix/external-blocked?from=z';

  it.each([
    ['<a href="https://e.org">', `<a href="${out}">`],
    ["<A HREF='//e.org/x'>", `<A HREF='${out}'>`],
    ['<a href=https://e.org/x>', `<a href=${out}>`],
    ['<a href=" h&#116;tps&colon;//e.org">', `<a href="${out}">`],
    ['<a href="ht\ntp://e.org">', `<a href="${out}">`],
    ['<a href="\\\\e.org">', `<a href="${out}">`],
    ['<a href="mailto:a@e.org">', `<a href="${out}">`],
    ["<a title=it's href=\"https://e.org\">", `<a title=it's href="${out}">`],
    ['<a title="a > b" href="https://e.org">', `<a title="a > b" href="${out}">`],
    ['<form action="https://e.org">', `<form action="${out}">`],
    ['<iframe src="https://e.org"></iframe>', `<iframe src="${out}"></iframe>`],
    ['<meta http-equiv="Refresh" content="0; URL=https://e.org">', `<meta http-equiv="Refresh" content="0;url=${out}">`],
    ['<base href="https://e.org/">', '<base href="">'],
  ])('rewrites %s', (source, expected) => {
    expect(rewrite(source)).toBe(`[bar]${expected}`);
  });

  it.each([
    '<a href="Tiger">', '<a href="../A/Tiger#x">', '<a href="#top">', '<a href="javascript:void(0)">',
    '<a href="/kiwix/content/z/Lion">', '<img src="https://e.org/a.png">', '<meta http-equiv="refresh" content="0;url=Main">',
    '<script>var a = "<a href=\\"https://e.org\\">";</script>', '<!-- <a href="https://e.org"> -->',
  ])('leaves %s alone', (source) => {
    expect(rewrite(source)).toBe(`[bar]${source}`);
  });

  it("moves kiwix-serve's own links, meta refresh and base under /kiwix", () => {
    expect(rewrite('<a href="/content/z/Löwe">')).toBe('[bar]<a href="/kiwix/content/z/Löwe">');
    expect(rewrite('<a href="/lib/content/z/L">', '/lib')).toBe('[bar]<a href="/kiwix/content/z/L">');
    expect(rewrite('<meta http-equiv="refresh" content="0;url=/content/z/Main">')).toBe(
      '[bar]<meta http-equiv="refresh" content="0;url=/kiwix/content/z/Main">',
    );
    expect(rewrite('<base href="/content/z/">')).toBe('[bar]<base href="/kiwix/content/z/">');
  });

  it('puts the bar in the page, wherever the body starts', () => {
    expect(rewrite('<!doctype html><html><body>x')).toBe('<!doctype html><html><body>[bar]x');
    expect(rewrite('<html><head><!-- <body> --><script>"<body>"</script></head>x')).toBe(
      '<html><head><!-- <body> --><script>"<body>"</script></head>[bar]x',
    );
  });

  it('stays fast on broken markup', () => {
    const start = performance.now();
    for (const piece of ['<a ', '<a href="', '<!--', '<', '<script>', '</']) rewrite(piece.repeat(100_000));
    expect(performance.now() - start).toBeLessThan(3000);
  });
});
