import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { crc32, deflateSync } from 'node:zlib';
import { scanPack } from '@kidnet/pack-builder';
import { STUDIO_KINDS } from '@kidnet/shared';
import { describe, expect, it } from 'vitest';
import { ContentRegistry } from '../src/content/registry.js';
import type { AppContext } from '../src/context.js';
import { parseThumbnail } from '../src/creations/thumbnail.js';
import { Browser, MAC, household } from './family.js';
import { testApp } from './helpers.js';

const PACKS_DIR = fileURLToPath(new URL('../../minisites/packs', import.meta.url));
const PACK_DIR = join(PACKS_DIR, 'create-studios');
const SVG_NS = 'http://www.w3.org/2000/svg';

function chunk(type: string, data: Buffer): Buffer {
  const body = Buffer.concat([Buffer.from(type, 'latin1'), data]);
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const sum = Buffer.alloc(4);
  sum.writeUInt32BE(crc32(body));
  return Buffer.concat([length, body, sum]);
}

function png(width = 2, height = 2, extra: Buffer = Buffer.alloc(0)): Buffer {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header.set([8, 2], 8);
  return Buffer.concat([
    Buffer.from('89504e470d0a1a0a', 'hex'),
    chunk('IHDR', header),
    extra,
    chunk('IDAT', deflateSync(Buffer.alloc((width * 3 + 1) * Math.min(height, 4), 0x7f))),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

const pngUrl = (bytes: Buffer = png()) => `data:image/png;base64,${bytes.toString('base64')}`;
const svgUrl = (svg: string) => `data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}`;
const svg = (inner: string, attributes = '') => svgUrl(`<svg xmlns="${SVG_NS}"${attributes}>${inner}</svg>`);

async function studioHome() {
  let ctx!: AppContext;
  const app = await testApp({ KIDNET_DEV_SIM: '1' }, {
    extraRoutes: (_instance, context) => {
      ctx = context;
    },
  });
  const home = await household(app);
  const ada = await home.signIn(MAC.ipad, home.ada);
  const ben = await home.signIn(MAC.tablet, home.ben, '5678');
  const create = async (child: Browser, fields: object = {}) => {
    const response = await child.post('/api/creations', {
      studioKind: 'paint', title: 'Sunset', data: { marks: [1, 2, 3] }, thumbnail: pngUrl(), ...fields,
    });
    expect(response.statusCode, response.body).toBe(201);
    return response.json();
  };
  const files = (profileId: string) => {
    const dir = join(ctx.config.creationsDir, profileId);
    return existsSync(dir) ? readdirSync(dir).sort() : [];
  };
  const pins = () => ctx.db.prepare('SELECT * FROM fridge_items').all() as Array<Record<string, unknown>>;
  /** Ada paints until her 20 minutes are gone, touching the screen every minute. */
  const useUpTime = async () => {
    const session = ctx.sessions.list().find((other) => other.role === 'child' && other.profileId === home.ada)!;
    ctx.tracker.heartbeat(session.id, { wing: 'create', itemId: null, active: true });
    for (let minute = 0; minute < 20; minute++) {
      await home.advance(60);
      ctx.tracker.activity(session.id);
    }
    return session.id;
  };
  return { ...home, ctx, adaId: home.ada, benId: home.ben, ada, ben, create, files, pins, useUpTime };
}

describe('/api/creations', () => {
  it('creates, lists, reads, updates and deletes', async () => {
    const { ada, adaId, create, files, ctx, advance } = await studioHome();
    const made = await create(ada);
    expect(made).toEqual({
      id: expect.any(String), studioKind: 'paint', title: 'Sunset', data: { marks: [1, 2, 3] },
      thumbnailUrl: `/api/creations/${made.id}/thumbnail`, sizeBytes: 17 + png().length, isPinnedFridge: false,
      createdAt: expect.any(String), updatedAt: expect.any(String),
    });
    expect(files(adaId)).toEqual([`${made.id}.json`, `${made.id}.png`]);
    expect(ctx.db.prepare('SELECT data_path FROM creations').pluck().get()).toBe(`${adaId}/${made.id}.json`);

    await advance(5);
    const comic = await create(ada, { studioKind: 'comic', title: 'Zap', thumbnail: undefined });
    expect(comic.thumbnailUrl).toBeNull();
    const list = async (query = '') => (await ada.get(`/api/creations${query}`)).json().creations;
    const summary = { ...made };
    delete summary.data;
    expect(await list('?studioKind=paint')).toEqual([summary]);
    expect(await list('?studioKind=story')).toEqual([]);
    expect((await list()).map(({ id }: { id: string }) => id)).toEqual([comic.id, made.id]);
    expect(await ada.outcome('GET', '/api/creations?studioKind=virus')).toEqual([400, 'bad_request']);
    expect((await ada.get(`/api/creations/${made.id}`)).json()).toEqual(made);

    await advance(5);
    const saved = (await ada.request('PUT', `/api/creations/${made.id}`, { title: ' Dawn ', data: [] })).json();
    expect(saved).toMatchObject({ title: 'Dawn', data: [], sizeBytes: 2 + png().length, createdAt: made.createdAt });
    expect(saved.updatedAt > made.updatedAt).toBe(true);
    expect((await list()).map(({ id }: { id: string }) => id)).toEqual([made.id, comic.id]);
    // Changing only the name leaves the project alone.
    await ada.request('PUT', `/api/creations/${made.id}`, { title: 'Dusk' });
    expect((await ada.get(`/api/creations/${made.id}`)).json()).toMatchObject({ title: 'Dusk', data: [] });

    expect((await ada.request('DELETE', `/api/creations/${made.id}`)).json()).toEqual({ ok: true });
    expect(files(adaId)).toEqual([`${comic.id}.json`]);
    for (const [method, path] of [['GET', ''], ['PUT', ''], ['DELETE', ''], ['GET', '/thumbnail'], ['POST', '/pin']] as const) {
      const body = method === 'PUT' ? { title: 'x' } : undefined;
      expect(await ada.outcome(method, `/api/creations/${made.id}${path}`, body)).toEqual([404, 'creation_not_found']);
    }
  });

  it('accepts every studio kind and refuses anything unusable', async () => {
    const { ada, create } = await studioHome();
    for (const studioKind of STUDIO_KINDS) expect((await create(ada, { studioKind })).studioKind).toBe(studioKind);
    const valid = { studioKind: 'paint', title: 'A', data: {} };
    for (const fields of [{ studioKind: 'x' }, { title: '  ' }, { title: 'a'.repeat(81) }, { data: undefined }, { data: null }]) {
      expect(await ada.outcome('POST', '/api/creations', { ...valid, ...fields })).toEqual([400, 'bad_request']);
    }
  });

  it('streams PNG and SVG previews that cannot run anything', async () => {
    const { ada, adaId, create, files } = await studioHome();
    const { id } = await create(ada);
    const picture = await ada.get(`/api/creations/${id}/thumbnail`);
    expect(picture.statusCode).toBe(200);
    expect(picture.headers).toMatchObject({ 'content-type': 'image/png', 'x-content-type-options': 'nosniff' });
    expect(picture.rawPayload.equals(png())).toBe(true);

    const shapes = `<svg xmlns="${SVG_NS}" viewBox="0 0 10 10"><rect width="10" height="10" fill="#fff"/></svg>`;
    await ada.request('PUT', `/api/creations/${id}`, { thumbnail: svgUrl(shapes) });
    const drawing = await ada.get(`/api/creations/${id}/thumbnail`);
    expect(drawing.headers['content-type']).toBe('image/svg+xml');
    expect(drawing.headers['content-security-policy']).toMatch(/default-src 'none'.*sandbox/);
    expect(drawing.body).toBe(shapes);
    // The old format's file is gone.
    expect(files(adaId)).toEqual([`${id}.json`, `${id}.svg`]);
  });

  it('keeps each child’s work to themselves, except for pictures on the fridge', async () => {
    const { ada, ben, browser, create, parent } = await studioHome();
    const { id } = await create(ada);
    const url = `/api/creations/${id}`;
    expect((await ben.get('/api/creations')).json()).toEqual({ creations: [] });
    for (const [method, path] of [['GET', ''], ['PUT', ''], ['DELETE', ''], ['POST', '/pin'], ['DELETE', '/pin'], ['GET', '/thumbnail']] as const) {
      const body = method === 'PUT' ? { title: 'Mine now' } : undefined;
      expect(await ben.outcome(method, url + path, body), `${method} ${path}`).toEqual([404, 'creation_not_found']);
    }
    const visitor = browser(MAC.visitor);
    expect(await visitor.outcome('GET', '/api/creations')).toEqual([401, 'unauthenticated']);
    expect(await visitor.outcome('GET', `${url}/thumbnail`)).toEqual([401, 'unauthenticated']);
    expect((await parent.get(`${url}/thumbnail`)).statusCode).toBe(200);
    expect(await parent.outcome('GET', url)).toEqual([403, 'child_required']);

    await ada.post(`${url}/pin`);
    expect((await ben.get(`${url}/thumbnail`)).statusCode).toBe(200);
    // Only the picture is shared, not the project.
    expect(await ben.outcome('GET', url)).toEqual([404, 'creation_not_found']);
    expect(await visitor.outcome('GET', `${url}/thumbnail`)).toEqual([401, 'unauthenticated']);
    await ada.request('DELETE', `${url}/pin`);
    expect(await ben.outcome('GET', `${url}/thumbnail`)).toEqual([404, 'creation_not_found']);
  });

  it('refuses bad previews, oversized projects and paths', async () => {
    const { ada, adaId, create, files, ctx } = await studioHome();
    const send = (fields: object) => ada.outcome('POST', '/api/creations', { studioKind: 'paint', title: 'A', data: {}, ...fields });
    expect(await send({ thumbnail: pngUrl(Buffer.from('<html>')) })).toEqual([400, 'invalid_thumbnail']);
    expect(await send({ thumbnail: svg('<script>alert(1)</script>') })).toEqual([400, 'invalid_thumbnail']);
    expect(await send({ thumbnail: pngUrl(png(2, 2, chunk('tEXt', Buffer.alloc(1024 * 1024)))) })).toEqual([413, 'payload_too_large']);
    expect(await send({ data: 'x'.repeat(2 * 1024 * 1024) })).toEqual([413, 'payload_too_large']);
    expect(await send({ data: 'x'.repeat(4 * 1024 * 1024) })).toEqual([413, 'payload_too_large']);
    expect(files(adaId)).toEqual([]);
    expect(ctx.db.prepare('SELECT COUNT(*) FROM creations').pluck().get()).toBe(0);

    // A full-size project is fine, and a client cannot choose where it goes.
    const made = await create(ada, { data: 'x'.repeat(2 * 1024 * 1024 - 2), id: '../../evil', data_path: '../evil', profileId: 'other' });
    expect(files(adaId)).toEqual([`${made.id}.json`, `${made.id}.png`]);
    for (const id of ['..%2f..%2fsecret.key', '%2e%2e%2fkidnet.db', '..%5ckidnet.db']) {
      expect((await ada.get(`/api/creations/${id}`)).statusCode).toBe(404);
      expect((await ada.get(`/api/creations/${id}/thumbnail`)).statusCode).toBe(404);
    }
    // Even a damaged row cannot be used to read another file.
    ctx.db.prepare('UPDATE creations SET thumbnail_path = ?').run('../kidnet.db');
    expect((await ada.get(`/api/creations/${made.id}/thumbnail`)).statusCode).toBe(500);
    // A failed update leaves the saved version as it was.
    expect(await ada.outcome('PUT', `/api/creations/${made.id}`, { data: {}, thumbnail: 'nope' })).toEqual([400, 'invalid_thumbnail']);
    expect((await ada.get(`/api/creations/${made.id}`)).json().data).toHaveLength(2 * 1024 * 1024 - 2);
  });

  it('checks PNG and SVG content strictly', () => {
    const good = png();
    const damaged = Buffer.from(good);
    damaged[good.length - 20]! ^= 0xff;
    for (const bytes of [
      damaged, good.subarray(0, -6), good.subarray(0, 8), Buffer.concat([good, Buffer.from('<script>')]), png(5000, 2), png(0, 2),
    ]) expect(() => parseThumbnail(pngUrl(bytes))).toThrow(/preview picture/);
    for (const url of [
      'data:text/html;base64,PGI+', 'https://kid.net/x.png', 'data:image/png,raw', 'data:image/png;base64,AAA', 'data:image/png;base64,AB==',
      svgUrl('plain text'), svgUrl('<svg/>'), svgUrl(`<html xmlns="${SVG_NS}"></html>`),
      svgUrl(`<!DOCTYPE svg [<!ENTITY a "b">]><svg xmlns="${SVG_NS}"/>`), svgUrl(`<svg xmlns="${SVG_NS}"/><svg xmlns="${SVG_NS}"/>`),
      svg('<g>'), svg('</g>'), svg('<!-- hi -->'), svg('<style>*{}</style>'), svg('<foreignObject/>'), svg('<image/>'), svg('<use/>'),
      svg('<a href="/x"><rect/></a>'), svg('<animate attributeName="x"/>'), svg('', ' onload="alert(1)"'), svg("<rect onclick='x'/>"),
      svg('<rect style="fill:red"/>'), svg('<rect fill="url(//evil/x)"/>'), svg('<rect fill="url(#a) url(x)"/>'),
      svg('<rect fill="javascript:x"/>'), svg('<rect fill="&#106;"/>'), svg('<rect x="1" x="2"/>'), svg('', ' xmlns:x="y"'),
    ]) expect(() => parseThumbnail(url), url).toThrow(/preview picture/);

    const allowed = `<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="${SVG_NS}" viewBox="0 0 1 1"><defs><linearGradient id="a"><stop offset="0" stop-color="#fff"/></linearGradient></defs><text x="1">A &amp; B</text><rect fill="url(#a)" /></svg>\n`;
    expect(parseThumbnail(svgUrl(allowed))).toMatchObject({ format: 'svg' });
  });

  it('saves during the two-minute grace, then stops', async () => {
    const { ada, create, ctx, advance, adaId, useUpTime } = await studioHome();
    const { id } = await create(ada);
    await useUpTime();
    expect(ctx.tracker.read(adaId)).toMatchObject({ remainingTotalSeconds: 0, windDown: 'grace_2m', status: 'active' });
    const save = (title: string) => ada.outcome('PUT', `/api/creations/${id}`, { title, data: { title } });
    const makeNew = () => ada.outcome('POST', '/api/creations', { studioKind: 'paint', title: 'Late', data: {} });
    expect(await save('In time')).toEqual([200, undefined]);
    expect(await makeNew()).toEqual([201, undefined]);

    ctx.tracker.change(adaId, () => ctx.profiles.setPaused(adaId, true));
    expect(await save('Paused')).toEqual([403, 'paused']);
    expect(await makeNew()).toEqual([403, 'paused']);
    ctx.tracker.change(adaId, () => ctx.profiles.setPaused(adaId, false));

    await advance(110);
    expect(await save('Just in time')).toEqual([200, undefined]);
    await advance(11);
    expect(await save('Too late')).toEqual([403, 'locked_quota']);
    expect(await makeNew()).toEqual([403, 'locked_quota']);
    expect(ctx.db.prepare('SELECT title FROM creations WHERE id = ?').pluck().get(id)).toBe('Just in time');
  });

  it('gives no grace outside the Create Wing, bedtime or a switched-off wing', async () => {
    const { ada, create, ctx, adaId, useUpTime, parent } = await studioHome();
    const { id } = await create(ada);
    const save = () => ada.outcome('PUT', `/api/creations/${id}`, { title: 'x' });
    const rules = (changes: object) => parent.request('PUT', `/api/admin/profiles/${adaId}`, changes);
    await rules({ enabledWings: ['learn'] });
    expect(await save()).toEqual([403, 'wing_disabled']);
    await rules({ enabledWings: ['learn', 'create'], schedule: { wed: [['06:00', '07:00']] } });
    expect(await save()).toEqual([403, 'locked_schedule']);
    await rules({ schedule: {} });
    expect(await save()).toEqual([200, undefined]);
    const session = await useUpTime();
    expect(await save()).toEqual([200, undefined]);
    ctx.tracker.heartbeat(session, { wing: 'play', itemId: null, active: true });
    expect(await save()).toEqual([403, 'locked_quota']);
  });
});

describe('The Family Fridge', () => {
  it('pins once, follows a new name, and unpins', async () => {
    const { ada, adaId, create, pins } = await studioHome();
    const { id } = await create(ada);
    const other = await create(ada, { title: 'Other' });
    await ada.post(`/api/creations/${other.id}/pin`);
    expect((await ada.post(`/api/creations/${id}/pin`)).json()).toMatchObject({ id, isPinnedFridge: true });
    await ada.post(`/api/creations/${id}/pin`);
    expect(pins()).toHaveLength(2);
    const [, pin] = pins();
    expect(pin).toMatchObject({ kind: 'creation_pin', author_profile_id: adaId, z_index: 2 });
    expect(pin!.pos_x).toBeGreaterThanOrEqual(250);
    expect(pin!.pos_x).toBeLessThanOrEqual(750);
    expect(pin!.pos_y).toBeGreaterThanOrEqual(160);
    expect(pin!.pos_y).toBeLessThanOrEqual(480);
    expect(JSON.parse(String(pin!.payload_json))).toEqual({ creationId: id, title: 'Sunset', studioKind: 'paint' });
    const renamed = await ada.request('PUT', `/api/creations/${id}`, { title: 'Dawn' });
    expect(renamed.json().isPinnedFridge).toBe(true);
    expect(JSON.parse(String(pins()[1]!.payload_json)).title).toBe('Dawn');

    expect((await ada.request('DELETE', `/api/creations/${id}/pin`)).json()).toMatchObject({ isPinnedFridge: false });
    expect(pins().map(({ payload_json }) => JSON.parse(String(payload_json)).creationId)).toEqual([other.id]);
  });

  it('loses the pins of a deleted creation, and nothing else', async () => {
    const { ada, create, pins, ctx } = await studioHome();
    const { id } = await create(ada);
    await ada.post(`/api/creations/${id}/pin`);
    const add = ctx.db.prepare(
      "INSERT INTO fridge_items (id, kind, payload_json, pos_x, pos_y, updated_at) VALUES (?, ?, ?, 0, 0, 'now')",
    );
    add.run('from-fridge', 'creation_pin', JSON.stringify({ creationId: id }));
    add.run('magnet', 'magnet_word', JSON.stringify({ text: id }));
    add.run('broken', 'creation_pin', 'not json');
    await ada.request('DELETE', `/api/creations/${id}`);
    expect(pins().map((pin) => pin.id).sort()).toEqual(['broken', 'magnet']);
  });
});

describe('/api/admin/creations', () => {
  it('shows, exports and deletes any child’s work', async () => {
    const { ada, ben, adaId, benId, create, files, parent, pins, ctx, advance } = await studioHome();
    const drawing = await create(ada);
    await advance(5);
    const story = await create(ben, { studioKind: 'story', title: 'The / Owl?', data: { pages: ['Hoo'] } });
    await ada.post(`/api/creations/${drawing.id}/pin`);

    const list = async (query = '') => (await parent.get(`/api/admin/creations${query}`)).json().creations;
    expect(await list()).toMatchObject([
      { id: story.id, child: { id: benId, name: 'Ben', avatarKey: 'owl' } },
      {
        id: drawing.id, thumbnailUrl: drawing.thumbnailUrl, isPinnedFridge: true,
        child: { id: adaId, name: 'Ada', avatarKey: 'fox', accentColor: expect.stringMatching(/^#/) },
      },
    ]);
    expect(await list(`?profileId=${adaId}&studioKind=`)).toHaveLength(1);
    expect(await list(`?profileId=${adaId}&studioKind=story`)).toEqual([]);

    expect((await parent.get(`/api/admin/creations/${story.id}`)).json()).toMatchObject({
      title: 'The / Owl?', data: { pages: ['Hoo'] },
      export: { fileName: 'The-Owl.story.json', formatVersion: 1, exportedAt: expect.any(String) },
    });

    expect((await parent.request('DELETE', `/api/admin/creations/${drawing.id}`)).json()).toEqual({ ok: true });
    expect(files(adaId)).toEqual([]);
    expect(pins()).toEqual([]);
    expect(await parent.outcome('GET', `/api/admin/creations/${drawing.id}`)).toEqual([404, 'creation_not_found']);
    expect(ctx.audit.page(1).entries[0]).toMatchObject({
      actorRole: 'caregiver', action: 'creation_deleted', targetType: 'creation', targetId: drawing.id,
      detail: { title: 'Sunset', studioKind: 'paint', profileId: adaId },
    });
  });

  it('is for caregivers only', async () => {
    const { ada, browser, create } = await studioHome();
    const { id } = await create(ada);
    for (const [method, path] of [['GET', ''], ['GET', `/${id}`], ['DELETE', `/${id}`]] as const) {
      expect(await ada.outcome(method, `/api/admin/creations${path}`)).toEqual([403, 'caregiver_required']);
      expect(await browser(MAC.visitor).outcome(method, `/api/admin/creations${path}`)).toEqual([401, 'unauthenticated']);
    }
  });
});

describe('create-studios pack', () => {
  const load = (path: string) => import(pathToFileURL(join(PACK_DIR, path)).href);

  it('passes the offline scan with nothing to report', async () => {
    const { manifest, issues, files } = await scanPack(PACK_DIR);
    expect(issues).toEqual([]);
    expect(manifest!.items.map(({ slug }) => slug)).toEqual([
      'studio-paint', 'studio-flipbook', 'studio-comic', 'studio-beat-lab', 'studio-story-book',
    ]);
    // `scanPack` fills this in for sources, so check the file itself.
    const written = JSON.parse(readFileSync(join(PACK_DIR, 'manifest.json'), 'utf8'));
    for (const item of written.items) {
      expect(item).toMatchObject({
        wing: 'create', type: 'studio_app', executionModel: 'client_static', inputModes: ['touch', 'mouse'],
        ageTiers: [1, 2, 3, 4], accessLevelDefault: 'guided', licenseSpdx: 'MIT', offlineVerified: true,
      });
    }
    for (const file of files) {
      const urls = readFileSync(file.absolute, 'utf8').match(/https?:\/\/[^\s"'`<>)]+/g) ?? [];
      expect(urls.filter((url) => url !== SVG_NS), file.path).toEqual([]);
    }
  });

  it('registers and serves all five studios to a child', async () => {
    const { ada, ctx } = await studioHome();
    new ContentRegistry(ctx.db, ctx.clock, PACKS_DIR).registerPack(PACK_DIR);
    const { items } = (await ada.get('/api/catalog?wing=create')).json();
    expect(items).toHaveLength(5);
    // The app reads packs from its own folder.
    for (const file of readdirSync(PACK_DIR, { recursive: true, withFileTypes: true })) {
      if (!file.isFile()) continue;
      const target = file.parentPath.replace(PACK_DIR, join(ctx.config.packsDir, 'create-studios'));
      mkdirSync(target, { recursive: true });
      writeFileSync(join(target, file.name), readFileSync(join(file.parentPath, file.name)));
    }
    for (const { slug, entryPath, thumbnailPath } of items) {
      for (const path of [entryPath, thumbnailPath, 'shared/kidnet-studio.js', 'shared/studio.css']) {
        expect((await ada.get(`/apps/${slug}/${path}`)).statusCode, `${slug}/${path}`).toBe(200);
      }
    }
  });

  it('makes beat previews that the server accepts', async () => {
    const { blankPattern, patternSvg, toggleStep, restorePattern } = await load('beat-lab/pattern.js');
    const beat = toggleStep(blankPattern(), 'drums', 0, 4);
    expect(beat.drums[0]).toBe('0000100000000000');
    expect(parseThumbnail(svgUrl(patternSvg(beat)))).toMatchObject({ format: 'svg' });
    expect(restorePattern({ bpm: 999, scale: 'x', drums: ['<b>'], melody: [] })).toMatchObject({ bpm: 180, scale: 'pentatonic' });
  });

  it('escapes everything a child writes in an exported book', async () => {
    const { bookHtml, restoreBook } = await load('story-book/book-html.js');
    const evil = '"><img src=x onerror=alert(1)><script>alert(1)</script>';
    const book = restoreBook({ author: evil, cover: `data:image/png;base64,AA" onload="x`, pages: [{ text: evil, picture: 'https://evil/x.png' }] });
    expect(book).toMatchObject({ cover: null, pages: [{ picture: null }] });
    const html: string = bookHtml(evil, book);
    expect(html).not.toMatch(/<script|<img|evil\/x/);
    expect(html.split('&lt;script&gt;')).toHaveLength(5);
  });

  it('undoes and redoes, joining quick typing into one step', async () => {
    const { History } = await load('shared/history.js');
    const history = new History('');
    history.push('a', 'text', 0);
    history.push('ab', 'text', 100);
    history.push('abc', 'text', 9_000);
    history.undo();
    expect(history.state).toBe('ab');
    history.undo();
    expect([history.state, history.canUndo]).toEqual(['', false]);
    history.redo();
    expect(history.state).toBe('ab');
    history.push('x');
    expect(history.canRedo).toBe(false);
  });

  it('resizes, fills and draws pixels', async () => {
    const { blankPixels, fillArea, paintLine, resizePixels } = await load('paint/pixels.js');
    const picture = blankPixels(16);
    paintLine(picture.cells, 16, [0, 8], [15, 8], '#000000');
    fillArea(picture.cells, 16, [0, 0], '#ffffff');
    expect(picture.cells.filter((cell: string | null) => cell === '#ffffff')).toHaveLength(8 * 16);
    expect(resizePixels(resizePixels(picture, 32), 16)).toEqual(picture);
  });

  it('keeps Paint & Pixel Studio and Voxel Sculptor 3D separated while saving, loading, and pinning', async () => {
    const { filterCompatibleCreations } = await load('shared/kidnet-studio.js');
    const { blankPixels, isPixels, restorePixels } = await load('paint/pixels.js');
    const voxels = await import(pathToFileURL(join(PACKS_DIR, 'labs-3d-learn/voxel-sculptor-3d/voxels.js')).href);

    const { ada, ben, create, pins, advance } = await studioHome();

    // 1. Save one 2D painting, one 2D pixel picture, and one 3D voxel sculpture (which shares studioKind: 'pixel').
    const paint = await create(ada, {
      studioKind: 'paint',
      title: 'Rainbow Hills',
      data: { base: null, marks: [{ t: 'pen', c: '#d62f3a', w: 10, p: [10, 10, 20, 20] }] },
    });
    await advance(5);
    const pixelData = blankPixels(16);
    pixelData.cells[0] = '#d62f3a';
    const pixel = await create(ada, {
      studioKind: 'pixel',
      title: 'Space Cat',
      data: pixelData,
    });
    await advance(5);
    const cells = voxels.blank();
    cells[voxels.at(12, 0, 12)] = 9;
    cells[voxels.at(12, 1, 12)] = 13;
    const voxel = await create(ada, {
      studioKind: 'pixel',
      title: 'Voxel Castle',
      data: voxels.toData(cells),
    });

    const all = (await ada.get('/api/creations')).json().creations;
    const readById = async (id: string) => (await ada.get(`/api/creations/${id}`)).json();

    const fullVoxel = await readById(voxel.id);
    const fullPixel = await readById(pixel.id);

    // 2. Paint & Pixel Studio sees only 2D paint/pixel drawings (never 3D voxel sculptures) in newest-first order.
    const paintCanOpen = (kind: string, data: Record<string, unknown>) =>
      kind === 'pixel' ? isPixels(data) : !data?.app;
    const paintList = await filterCompatibleCreations(all, readById, {
      kinds: ['paint', 'pixel'],
      sharedKinds: ['pixel'],
      canOpen: paintCanOpen,
    });
    expect(paintList.map((entry: { id: string }) => entry.id)).toEqual([pixel.id, paint.id]);
    expect(paintCanOpen('pixel', fullVoxel.data)).toBe(false);
    expect(() => restorePixels(fullVoxel.data)).toThrow(/Not a pixel picture/);
    expect(restorePixels(fullPixel.data)).toEqual(pixelData);

    // 3. Voxel Sculptor sees only 3D voxel sculptures (never 2D paint or 2D pixel drawings).
    const pixelCandidates = (await ada.get('/api/creations?studioKind=pixel')).json().creations;
    const voxelList: Array<{ id: string }> = [];
    for (const candidate of pixelCandidates) {
      const full = await readById(candidate.id);
      if (voxels.isSculpture(full.data)) voxelList.push(candidate);
    }
    expect(voxelList.map((entry) => entry.id)).toEqual([voxel.id]);
    expect(voxels.isSculpture(fullPixel.data)).toBe(false);
    expect(() => voxels.fromData(fullPixel.data)).toThrow(/Not a block sculpture/);
    const restoredCells = voxels.fromData(fullVoxel.data);
    expect(voxels.get(restoredCells, 12, 0, 12)).toBe(9);
    expect(voxels.get(restoredCells, 12, 1, 12)).toBe(13);

    // 4. Both creations still pin cleanly to The Family Fridge and share thumbnails with siblings.
    expect((await ada.post(`/api/creations/${pixel.id}/pin`)).json().isPinnedFridge).toBe(true);
    expect((await ada.post(`/api/creations/${voxel.id}/pin`)).json().isPinnedFridge).toBe(true);
    expect(pins()).toHaveLength(2);
    expect((await ben.get(`/api/creations/${pixel.id}/thumbnail`)).statusCode).toBe(200);
    expect((await ben.get(`/api/creations/${voxel.id}/thumbnail`)).statusCode).toBe(200);
  });
});
