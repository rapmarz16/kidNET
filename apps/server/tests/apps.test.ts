import { symlinkSync, writeFileSync } from 'node:fs';
import { connect } from 'node:net';
import { join } from 'node:path';
import type { CreateProfile } from '@kidnet/shared';
import { describe, expect, it } from 'vitest';
import { APP_CONTENT_SECURITY_POLICY, buildAppContentSecurityPolicy } from '../src/proxy/apps.js';
import { ADA, MAC, household } from './family.js';
import { tempDir, testApp } from './helpers.js';
import { manifestItem, writePack } from './packs.js';

async function arcade({ xAccel = false, ada = {} as Partial<CreateProfile> } = {}) {
  const packsDir = join(tempDir(), 'packs');
  const packDir = writePack(
    packsDir,
    'mixed',
    [
      manifestItem('maze', { wing: 'play', thumbnail: 'maze/thumb.png' }),
      manifestItem('maze2', { wing: 'play', minAge: 13, ageTiers: [4], accessLevelDefault: 'expanded' }),
      manifestItem('teen', { wing: 'play', minAge: 13, ageTiers: [4], accessLevelDefault: 'expanded' }),
      manifestItem('paint', { wing: 'create', type: 'studio_app' }),
      manifestItem('sums', { wing: 'learn' }),
    ],
    {
      'maze/index.html': '<h1>Maze</h1>',
      'maze/a b#1.js': 'let a;',
      'maze/game.wasm': Buffer.from('0061736d', 'hex'),
      'maze/thumb.png': 'png',
      'maze/empty.bin': Buffer.alloc(0),
      'maze/atlas.pmtiles': Buffer.concat([Buffer.from('PMTiles\x03'), Buffer.from('0123456789abcdefghijklmnopqrstuvwxyz')]),
      'maze2/secret.js': 'prefix-sibling-secret',
      'teen/secret.js': 'secret',
      'lib/shared.js': 'shared',
      'CREDITS.json': '{"entries":[]}',
    },
  );
  writePack(packsDir, 'flat', [manifestItem('flat-game', { entryPath: 'index.html' })]);
  const app = await testApp({
    KIDNET_DEV_SIM: '1',
    KIDNET_PACKS_DIR: packsDir,
    KIDNET_USE_X_ACCEL: xAccel ? '1' : '0',
  });
  const home = await household(app, [{ ...ADA, ...ada }]);
  return { ...home, child: await home.signIn(MAC.ipad, home.ada), packsDir, packDir };
}

describe('/apps/:slug/*', () => {
  it('streams files from disk with the right headers', async () => {
    const { child } = await arcade();
    const devCsp = buildAppContentSecurityPolicy(true);
    const page = await child.get('/apps/maze/maze/index.html');
    expect(page.body).toBe('<h1>Maze</h1>');
    expect(page.headers).toMatchObject({
      'content-type': 'text/html; charset=utf-8',
      'cache-control': 'private, max-age=86400',
      'x-content-type-options': 'nosniff',
      'content-security-policy': devCsp,
    });
    expect(page.headers).not.toHaveProperty('x-accel-redirect');
    expect(APP_CONTENT_SECURITY_POLICY).toMatch(
      /^sandbox allow-scripts allow-same-origin allow-pointer-lock allow-forms allow-downloads allow-modals;/,
    );
    expect(APP_CONTENT_SECURITY_POLICY).not.toMatch(/allow-popups|allow-top-navigation/);
    expect(APP_CONTENT_SECURITY_POLICY).toContain("connect-src 'self' ws://kid.net;");
    expect(devCsp).toContain("connect-src 'self' ws://127.0.0.1:* ws://localhost:*;");
    expect((await child.get('/apps/maze/maze/game.wasm')).headers['content-type']).toBe('application/wasm');
    expect((await child.get('/apps/maze/maze/a%20b%231.js')).body).toBe('let a;');
    expect(page.headers['accept-ranges']).toBe('bytes');
  });

  it('supports single HTTP Range requests (206/416) in direct-serve mode including .pmtiles', async () => {
    const { app, child } = await arcade();
    const getRange = (url: string, range?: string) =>
      app.inject({
        method: 'GET',
        url,
        headers: {
          'x-kidnet-sim-mac': child.mac,
          ...(child.cookie && { cookie: child.cookie }),
          ...(range !== undefined && { range }),
        },
      });

    const pmtilesUrl = '/apps/maze/maze/atlas.pmtiles';
    const full = await getRange(pmtilesUrl);
    expect(full.statusCode).toBe(200);
    expect(full.headers['accept-ranges']).toBe('bytes');
    expect(full.headers['content-type']).toBe('application/octet-stream');
    const total = full.rawPayload.length;
    expect(total).toBe(44);

    // Explicit range (PMTiles 8-byte magic + spec version)
    const magic = await getRange(pmtilesUrl, 'bytes=0-7');
    expect(magic.statusCode).toBe(206);
    expect(magic.headers['accept-ranges']).toBe('bytes');
    expect(magic.headers['content-range']).toBe(`bytes 0-7/${total}`);
    expect(magic.headers['content-length']).toBe('8');
    expect(magic.rawPayload.equals(Buffer.from('PMTiles\x03'))).toBe(true);

    // Explicit range with end beyond file size clamps to size - 1
    const clamped = await getRange(pmtilesUrl, 'bytes=40-999');
    expect(clamped.statusCode).toBe(206);
    expect(clamped.headers['content-range']).toBe(`bytes 40-43/${total}`);
    expect(clamped.headers['content-length']).toBe('4');
    expect(clamped.body).toBe('wxyz');

    // Open-ended range (bytes=start-)
    const openEnded = await getRange(pmtilesUrl, 'bytes=38-');
    expect(openEnded.statusCode).toBe(206);
    expect(openEnded.headers['content-range']).toBe(`bytes 38-43/${total}`);
    expect(openEnded.headers['content-length']).toBe('6');
    expect(openEnded.body).toBe('uvwxyz');

    // Suffix range (bytes=-suffix)
    const suffix = await getRange(pmtilesUrl, 'bytes=-5');
    expect(suffix.statusCode).toBe(206);
    expect(suffix.headers['content-range']).toBe(`bytes 39-43/${total}`);
    expect(suffix.headers['content-length']).toBe('5');
    expect(suffix.body).toBe('vwxyz');

    // Suffix larger than file returns entire file as 206
    const bigSuffix = await getRange(pmtilesUrl, 'bytes=-500');
    expect(bigSuffix.statusCode).toBe(206);
    expect(bigSuffix.headers['content-range']).toBe(`bytes 0-43/${total}`);
    expect(bigSuffix.rawPayload.equals(full.rawPayload)).toBe(true);

    // Invalid and unsatisfiable ranges -> 416 with Content-Range: bytes */<size>
    for (const bad of ['bytes=44-50', 'bytes=999-', 'bytes=10-5', 'bytes=-0', 'bytes=-', 'bytes=0-1, 2-3', 'items=0-5', 'bytes=abc-def']) {
      const res = await getRange(pmtilesUrl, bad);
      expect(res.statusCode, bad).toBe(416);
      expect(res.headers['accept-ranges'], bad).toBe('bytes');
      expect(res.headers['content-range'], bad).toBe(`bytes */${total}`);
    }

    // 0-byte file requested with a Range -> 416 with bytes */0 (and normal GET -> 200)
    const emptyFull = await getRange('/apps/maze/maze/empty.bin');
    expect(emptyFull.statusCode).toBe(200);
    expect(emptyFull.headers['accept-ranges']).toBe('bytes');
    const emptyRange = await getRange('/apps/maze/maze/empty.bin', 'bytes=0-0');
    expect(emptyRange.statusCode).toBe(416);
    expect(emptyRange.headers['content-range']).toBe('bytes */0');
  });

  it('hands files to nginx when X-Accel is on', async () => {
    const { child } = await arcade({ xAccel: true });
    const response = await child.get('/apps/maze/maze/a%20b%231.js');
    expect(response.statusCode).toBe(200);
    expect(response.body).toBe('');
    expect(response.headers).toMatchObject({
      'x-accel-redirect': '/_internal/packs/mixed/maze/a%20b%231.js',
      'content-type': 'text/javascript; charset=utf-8',
      'cache-control': 'private, max-age=86400',
      'content-security-policy': buildAppContentSecurityPolicy(true),
    });
    const denied = await child.get('/apps/teen/teen/index.html');
    expect(denied.statusCode).toBe(403);
    expect(denied.headers).not.toHaveProperty('x-accel-redirect');
    expect(denied.headers['cache-control']).toBe('no-store');
  });

  it('sends a bare address to the entry file', async () => {
    const { child } = await arcade();
    for (const url of ['/apps/maze', '/apps/maze/']) {
      const response = await child.get(url);
      expect([response.statusCode, response.headers.location]).toEqual([302, '/apps/maze/maze/index.html']);
    }
    expect((await child.get('/apps/flat-game')).headers.location).toBe('/apps/flat-game/index.html');
    expect((await child.get('/apps/flat-game/')).body).toBe('<p>index.html</p>');
  });

  it('needs a signed-in child who may open the item', async () => {
    const { child, parent, browser, ada } = await arcade();
    expect(await browser(MAC.visitor).outcome('GET', '/apps/maze/maze/index.html')).toEqual([401, 'unauthenticated']);
    expect(await parent.outcome('GET', '/apps/maze/maze/index.html')).toEqual([403, 'child_required']);
    expect(await child.outcome('GET', '/apps/teen/teen/index.html')).toEqual([403, 'age_gated']);
    expect(await child.outcome('GET', '/apps/nothing/index.html')).toEqual([404, 'content_not_found']);

    const id = (await parent.get('/api/admin/content?q=maze')).json().items[0].id;
    await parent.request('PUT', '/api/admin/overrides', { profileId: ada, contentId: id, decision: 'block' });
    expect(await child.outcome('GET', '/apps/maze/maze/index.html')).toEqual([403, 'child_blocked']);
    await parent.request('PATCH', `/api/admin/content/${id}`, { isEnabledGlobal: false });
    expect(await child.outcome('GET', '/apps/maze/maze/index.html')).toEqual([403, 'global_disabled']);
    await parent.request('PUT', `/api/admin/profiles/${ada}`, { enabledWings: ['play'] });
    expect(await child.outcome('GET', '/apps/sums/sums/index.html')).toEqual([403, 'wing_disabled']);
    await parent.request('PUT', `/api/admin/profiles/${ada}`, { enabledWings: ['learn'], accessLevel: 'guided' });
    expect((await child.get('/apps/sums/sums/index.html')).statusCode).toBe(200);
  });

  it('does not let one item open the files of another, including prefix-sharing sibling folders', async () => {
    const { child, parent, ada } = await arcade();
    expect(await child.outcome('GET', '/apps/maze/teen/index.html')).toEqual([403, 'not_in_item']);
    expect(await child.outcome('GET', '/apps/maze/teen/secret.js')).toEqual([403, 'not_in_item']);
    expect(await child.outcome('GET', '/apps/maze/maze2/secret.js')).toEqual([403, 'not_in_item']);
    expect((await child.get('/apps/maze/lib/shared.js')).body).toBe('shared');
    expect((await child.get('/apps/maze/sums/index.html')).statusCode).toBe(200);
    for (const name of ['manifest.json', 'checksums.sha256', 'CREDITS.json']) {
      expect((await child.get(`/apps/maze/${name}`)).statusCode).toBe(404);
    }
    const id = (await parent.get('/api/admin/content?q=teen')).json().items[0].id;
    await parent.request('PUT', '/api/admin/overrides', { profileId: ada, contentId: id, decision: 'allow' });
    expect((await child.get('/apps/maze/teen/secret.js')).body).toBe('secret');
  });

  it('rejects unsafe paths', async () => {
    const { child, packsDir, packDir } = await arcade();
    writeFileSync(join(packsDir, 'outside.txt'), 'outside');
    for (const path of ['..%2foutside.txt', 'maze%2f..%2f..%2foutside.txt', '..%5coutside.txt', '%252e%252e/outside.txt', 'C:%2fx', 'a%00b', 'a%0db', 'a%0ab']) {
      expect(await child.outcome('GET', `/apps/maze/${path}`), path).toEqual([400, 'unsafe_path']);
    }
    expect((await child.get('/apps/maze/%zz')).statusCode).toBe(400);
    expect(await child.outcome('GET', '/apps/maze/maze')).toEqual([404, 'not_found']);
    expect(await child.outcome('GET', '/apps/maze/maze/none.js')).toEqual([404, 'not_found']);
    symlinkSync(packsDir, join(packDir, 'maze', 'link'), 'junction');
    expect(await child.outcome('GET', '/apps/maze/maze/link/outside.txt')).toEqual([403, 'unsafe_path']);
  });

  it('rejects a literal .. that no client library has tidied away', async () => {
    const { app, child } = await arcade();
    const address = new URL(await app.listen({ host: '127.0.0.1', port: 0 }));
    const answer = await new Promise<string>((resolve, reject) => {
      const socket = connect(Number(address.port), '127.0.0.1');
      let text = '';
      socket.on('data', (chunk) => (text += chunk)).on('close', () => resolve(text)).on('error', reject);
      socket.write(`GET /apps/maze/../../outside.txt HTTP/1.1\r\nHost: kid.net\r\nCookie: ${child.cookie}\r\nX-Kidnet-Sim-Mac: ${child.mac}\r\nConnection: close\r\n\r\n`);
    });
    expect(answer).toMatch(/^HTTP\/1\.1 400 /);
  });
});

describe('time limits on /apps', () => {
  const open = '/apps/maze/maze/index.html';

  it('stops when paused, asleep or out of time', async () => {
    const { child, parent, ada, advance } = await arcade();
    await parent.post(`/api/admin/profiles/${ada}/pause`);
    expect(await child.outcome('GET', open)).toEqual([403, 'paused']);
    await parent.post(`/api/admin/profiles/${ada}/resume`);
    await parent.request('PUT', `/api/admin/profiles/${ada}`, { schedule: { wed: [] } });
    expect(await child.outcome('GET', open)).toEqual([403, 'locked_schedule']);
    await parent.request('PUT', `/api/admin/profiles/${ada}`, { schedule: {} });

    // Opening the game starts the clock, with no portal page involved.
    for (let minute = 0; minute < 20; minute++) {
      expect((await child.get(open)).statusCode).toBe(200);
      await advance(60);
    }
    expect(await child.outcome('GET', open)).toEqual([403, 'locked_quota']);
    expect(await child.outcome('GET', '/apps/paint/paint/index.html')).toEqual([403, 'locked_quota']);
  });

  it('applies each wing cap to its own wing only', async () => {
    const { child, advance } = await arcade({
      ada: { wingQuotas: { play: { minutes: 1, exemptFromTotal: false }, learn: { minutes: 0, exemptFromTotal: true } } },
    });
    await child.get(open);
    await advance(61);
    expect((await child.me()).status).toBe('locked_quota');
    expect(await child.outcome('GET', open)).toEqual([403, 'locked_quota']);
    expect((await child.get('/apps/sums/sums/index.html')).statusCode).toBe(200);
  });

  it('keeps only the Create Wing open during the save grace', async () => {
    const { child, advance } = await arcade({ ada: { dailyQuotaWeekdayMinutes: 1 } });
    await child.get('/apps/paint/paint/index.html');
    await advance(61);
    expect((await child.me()).windDown).toBe('grace_2m');
    expect((await child.get('/apps/paint/paint/index.html')).statusCode).toBe(200);
    expect(await child.outcome('GET', open)).toEqual([403, 'locked_quota']);
    await advance(121);
    expect(await child.outcome('GET', '/apps/paint/paint/index.html')).toEqual([403, 'locked_quota']);
  });
});
