import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { gzipSync } from 'node:zlib';
import { buildPack } from '@kidnet/pack-builder';
import { kidpackManifestSchema, type AuditEntry } from '@kidnet/shared';
import { describe, expect, it } from 'vitest';
import { recoverInterruptedInstalls } from '../src/usb/index.js';
import { household } from './family.js';
import { tempDir, testApp } from './helpers.js';
import { manifestItem, writePack, zimItem, type Files } from './packs.js';

const SWF = Buffer.from('FWS\x06rest of the movie', 'latin1');
const SB3 = Buffer.from('PK\x03\x04project', 'latin1');
const TIC = Buffer.from([5, 4, 0, 0, 99, 108, 115, 40]);
const WASM = Buffer.from('0061736d01000000', 'hex');
const ZIM = Buffer.concat([Buffer.from('ZIM\x04', 'latin1'), Buffer.alloc(500, 7)]);
const RULES = { minAge: 6, maxAge: 12, ageTiers: [2, 3], accessLevelDefault: 'guided' };

function write(root: string, files: Files) {
  for (const [path, content] of Object.entries(files)) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), content);
  }
}

/** A tar.gz with exactly these entries. pack-builder itself refuses to write bad ones. */
function archive(entries: Record<string, string | Buffer>): Buffer {
  const blocks: Buffer[] = [];
  for (const [path, value] of Object.entries(entries)) {
    const content = Buffer.from(value);
    const header = Buffer.alloc(512);
    header.write(path, 0);
    header.write('0000644\0', 100);
    header.write(`${content.length.toString(8).padStart(11, '0')}\0`, 124);
    header.write('        0ustar\x0000', 148);
    const sum = header.reduce((total, byte) => total + byte, 0);
    header.write(`${sum.toString(8).padStart(6, '0')}\0 `, 148);
    blocks.push(header, content, Buffer.alloc((512 - (content.length % 512)) % 512));
  }
  return gzipSync(Buffer.concat([...blocks, Buffer.alloc(1024)]));
}

const packManifest = (slug = 'usb-pack', licenseSpdx = 'MIT') =>
  JSON.stringify({
    schemaVersion: 1,
    pack: { slug, title: 'USB Pack', version: '1.0.0', license: licenseSpdx, attribution: 'Us' },
    items: [{ ...manifestItem(`${slug}-item`), entryPath: 'app/index.html', licenseSpdx }],
  });

/** A complete archive with correct checksums, whatever is in it. */
function signedPack(files: Record<string, string | Buffer>, manifest = packManifest()): Buffer {
  const all = { 'manifest.json': manifest, 'app/index.html': '<p>Hello</p>', ...files };
  const sums = Object.entries(all).map(
    ([path, content]) => `${createHash('sha256').update(content).digest('hex')}  ${path}\n`,
  );
  return archive({ ...all, 'checksums.sha256': sums.join('') });
}

async function setup(env: NodeJS.ProcessEnv = {}) {
  const dir = tempDir();
  const usb = join(dir, 'drives', 'sda1');
  const commands: string[][] = [];
  let failing = false;
  mkdirSync(usb, { recursive: true });
  const app = await testApp(
    {
      KIDNET_DEV_SIM: '1',
      KIDNET_USB_ROOT: join(dir, 'drives'),
      KIDNET_PACKS_DIR: join(dir, 'packs'),
      KIDNET_ZIMS_DIR: join(dir, 'zims'),
      ...env,
    },
    {
      runCommand: async (command, args) => {
        commands.push([command, ...args]);
        if (failing) throw new Error('exit code 1');
      },
    },
  );
  const home = await household(app);
  const { parent } = home;
  const audit = async () =>
    ((await parent.get('/api/admin/audit')).json().entries as AuditEntry[]).map((entry) => entry.action);
  const post = async (path: string, body: object) => {
    const response = await parent.post(`/api/admin/usb/${path}`, { drive: 'sda1', ...body });
    return { status: response.statusCode, body: response.json() };
  };
  const packs = join(dir, 'packs');
  const zims = join(dir, 'zims');
  /** Unfinished work, which must never be left behind. */
  const leftovers = () => [packs, zims].flatMap((root) => (existsSync(root) ? readdirSync(root) : [])).filter((name) => name.startsWith('.'));
  return { ...home, dir, usb, packs, zims, commands, audit, post, leftovers, fail: (value = true) => (failing = value) };
}

const game = (path: string, title = path, extra: object = {}) => ({ path, title, inputModes: ['mouse'], ...RULES, ...extra });

describe('drives', () => {
  it('lists real and simulated drives with the space for packs', async () => {
    const { parent, usb } = await setup();
    const { drives, storage } = (await parent.get('/api/admin/usb/drives')).json();
    expect(drives).toEqual([
      { id: 'sda1', label: 'USB drive (sda1)', mountPath: usb, simulated: false, ejected: false },
      { id: 'mock-usb', label: 'Mock USB drive', mountPath: expect.any(String), simulated: true, ejected: false },
    ]);
    expect(storage.packsTotalBytes).toBeGreaterThanOrEqual(storage.packsFreeBytes);
    expect(storage.packsFreeBytes).toBeGreaterThan(0);
  });

  it('is for caregivers only', async () => {
    const { signIn, ada, app, browser } = await setup();
    const child = await signIn('f0:18:98:10:00:02', ada);
    const stranger = browser('a4:77:33:10:00:03');
    for (const path of ['drives', 'browse?drive=sda1', 'preview?drive=sda1&path=a.swf', 'preview-shell/swf?drive=sda1&path=a.swf', 'preview-runtime/runtimes/runtime.js']) {
      expect((await child.get(`/api/admin/usb/${path}`)).statusCode, path).toBe(403);
      expect((await stranger.get(`/api/admin/usb/${path}`)).statusCode, path).toBe(401);
    }
    for (const path of ['inspect', 'install/kidpack', 'install/zim', 'install/byo', 'eject']) {
      expect((await app.inject({ method: 'POST', url: `/api/admin/usb/${path}` })).statusCode, path).toBe(401);
    }
  });

  it('browses folders and detects what can be imported', async () => {
    const { parent, usb } = await setup();
    write(usb, { 'games/a.swf': SWF, 'wiki.zim': ZIM, 'notes.txt': 'x' });
    expect((await parent.get('/api/admin/usb/browse?drive=sda1')).json()).toEqual({
      drive: 'sda1',
      path: '',
      entries: [
        { name: 'games', path: 'games', type: 'directory', sizeBytes: 0, contentKind: null },
        { name: 'notes.txt', path: 'notes.txt', type: 'file', sizeBytes: 1, contentKind: null },
        { name: 'wiki.zim', path: 'wiki.zim', type: 'file', sizeBytes: ZIM.length, contentKind: 'zim' },
      ],
    });
    expect((await parent.get('/api/admin/usb/browse?drive=sda1&path=games')).json().entries).toHaveLength(1);
    expect(await parent.outcome('GET', '/api/admin/usb/browse?drive=sdz9')).toEqual([404, 'usb_drive_not_found']);
    expect((await parent.get('/api/admin/usb/browse?drive=..')).statusCode).toBe(400);
  });

  it('never leaves the drive, by path or by link', async () => {
    const { parent, usb, dir, post, packs } = await setup();
    write(dir, { 'outside/secret.swf': SWF, 'outside/secret.zim': ZIM, 'outside/secret.kidpack': 'x' });
    symlinkSync(join(dir, 'outside'), join(usb, 'link'), 'junction');
    const names = (await parent.get('/api/admin/usb/browse?drive=sda1')).json().entries;
    expect(names).toEqual([]);
    for (const folder of ['link', '../../outside', join(dir, 'outside').replaceAll('\\', '/'), '..\\..\\outside', '%2e%2e/%2e%2e/outside']) {
      const swf = encodeURIComponent(`${folder}/secret.swf`);
      expect(await parent.outcome('GET', `/api/admin/usb/browse?drive=sda1&path=${encodeURIComponent(folder)}`)).toEqual([400, 'unsafe_path']);
      expect(await parent.outcome('GET', `/api/admin/usb/preview?drive=sda1&path=${swf}`)).toEqual([400, 'unsafe_path']);
      expect(await parent.outcome('GET', `/api/admin/usb/preview-shell/swf?drive=sda1&path=${swf}`)).toEqual([400, 'unsafe_path']);
      for (const extension of ['swf', 'zim', 'kidpack']) {
        expect((await post('inspect', { path: `${folder}/secret.${extension}` })).body.error.code).toBe('unsafe_path');
      }
      const installs = [
        await post('install/kidpack', { path: `${folder}/secret.kidpack` }),
        await post('install/zim', { path: `${folder}/secret.zim`, title: 'Secret', ...RULES }),
        await post('install/byo', { items: [game(`${folder}/secret.swf`, 'Secret')] }),
      ];
      expect(installs.map(({ body }) => body.error.code)).toEqual(['unsafe_path', 'unsafe_path', 'unsafe_path']);
    }
    expect(existsSync(packs)).toBe(false);
  });

  it('ejects a mock drive without running anything', async () => {
    const { parent, commands, post, audit } = await setup({ KIDNET_USB_EJECT_COMMAND: '/bin/eject' });
    expect(await post('eject', { drive: 'mock-usb' })).toEqual({
      status: 200,
      body: { ok: true, drive: 'mock-usb', ejected: true, commandRan: false },
    });
    expect(commands).toEqual([]);
    expect((await parent.get('/api/admin/usb/drives')).json().drives[1]).toMatchObject({ id: 'mock-usb', ejected: true });
    expect(await parent.outcome('GET', '/api/admin/usb/browse?drive=mock-usb')).toEqual([409, 'usb_ejected']);
    expect(await audit()).toContain('usb_ejected');
  });

  it('unmounts a real drive with the configured command, and says when that fails', async () => {
    const { commands, post, fail, audit } = await setup({ KIDNET_USB_EJECT_COMMAND: '/bin/eject' });
    fail();
    expect(await post('eject', {})).toMatchObject({ status: 500, body: { error: { code: 'usb_eject_failed' } } });
    expect(await audit()).not.toContain('usb_ejected');
    fail(false);
    expect((await post('eject', {})).body).toMatchObject({ ejected: true, commandRan: true });
    expect(commands).toEqual([['/bin/eject', 'sda1'], ['/bin/eject', 'sda1']]);
  });

  it('recognises a drive that was ejected and plugged in again', async () => {
    const { parent, usb, post } = await setup();
    await post('eject', {});
    const state = async () => (await parent.get('/api/admin/usb/drives')).json().drives[0].ejected;
    expect(await state()).toBe(true);
    rmSync(usb, { recursive: true });
    await parent.get('/api/admin/usb/drives');
    // A different folder in the same place, as after a new mount.
    mkdirSync(usb);
    expect(await state()).toBe(false);
  });
});

describe('.kidpack import (QA-09)', () => {
  it('imports the sample pack of the simulator', async () => {
    const { post } = await setup();
    const at = { drive: 'mock-usb', path: 'starter-pack-1.0.0.kidpack' };
    expect((await post('inspect', at)).body).toMatchObject({ canInstall: true, issues: [] });
    expect((await post('install/kidpack', at)).body).toMatchObject({ slug: 'starter-pack', itemCount: 1 });
  });

  it('inspects without installing, then installs', async () => {
    const { post, usb, packs, leftovers, audit, ada, signIn } = await setup();
    const source = tempDir();
    write(source, { 'manifest.json': packManifest(), 'app/index.html': '<p>Hello</p>' });
    await buildPack(source, usb);
    const path = 'usb-pack-1.0.0.kidpack';

    const report = (await post('inspect', { path })).body;
    expect(report).toEqual({
      kind: 'kidpack', drive: 'sda1', path,
      sizeBytes: expect.any(Number), requiredBytes: expect.any(Number), freeBytes: expect.any(Number), hasSpace: true,
      pack: { slug: 'usb-pack', title: 'USB Pack', version: '1.0.0', license: 'MIT', attribution: 'Us', itemCount: 1 },
      items: [{
        slug: 'usb-pack-item', title: 'usb-pack-item', wing: 'learn', type: 'html5_app',
        minAge: 4, maxAge: 18, ageTiers: [1, 2, 3, 4], licenseSpdx: 'MIT',
      }],
      issues: [],
      canInstall: true,
    });
    expect(readdirSync(packs)).toEqual([]);

    const { status, body } = await post('install/kidpack', { path });
    expect([status, body]).toEqual([200, { packId: expect.any(String), slug: 'usb-pack', title: 'USB Pack', itemCount: 1 }]);
    expect(leftovers()).toEqual([]);
    expect(await audit()).toContain('usb_kidpack_installed');
    const child = await signIn('f0:18:98:10:00:02', ada);
    expect((await child.get('/apps/usb-pack-item/app/index.html')).body).toBe('<p>Hello</p>');

    // A newer version replaces the files and keeps the pack's identity.
    writeFileSync(join(usb, 'v2.kidpack'), signedPack({ 'app/index.html': '<p>Version 2</p>' }));
    expect((await post('install/kidpack', { path: 'v2.kidpack' })).body.packId).toBe(body.packId);
    expect((await child.get('/apps/usb-pack-item/app/index.html')).body).toBe('<p>Version 2</p>');
  });

  const good = { 'app/game.js': 'let a = 1;' };
  it.each<[name: string, code: string, file: () => Buffer]>([
    ['a changed file', 'checksum-mismatch', () => archive({
      'manifest.json': packManifest(), 'app/index.html': '<p>Changed</p>',
      'checksums.sha256': ['manifest.json', 'app/index.html'].map((path) => `${createHash('sha256').update(path === 'manifest.json' ? packManifest() : '<p>Hello</p>').digest('hex')}  ${path}\n`).join(''),
    })],
    ['no checksums', 'checksum-missing', () => archive({ 'manifest.json': packManifest(), 'app/index.html': 'x' })],
    ['a path that leaves the pack', 'unsafe-path', () => signedPack({ '../../evil.txt': 'x' })],
    ['an absolute path', 'unsafe-path', () => signedPack({ '/etc/evil': 'x' })],
    ['a shell script', 'executable', () => signedPack({ 'app/run.sh': 'echo hi' })],
    ['an ELF binary with a harmless name', 'executable', () => signedPack({ 'app/data.bin': Buffer.from('7f454c4602010100', 'hex') })],
    ['a script from the internet', 'external-url', () => signedPack({ 'app/index.html': '<script src="https://cdn.example.com/x.js"></script>' })],
    ['a license that is not allowed', 'license-not-allowed', () => signedPack(good, packManifest('usb-pack', 'CC-BY-NC-SA-4.0'))],
    ['a damaged archive', 'archive-invalid', () => signedPack(good).subarray(0, 200)],
    ['no archive at all', 'archive-invalid', () => Buffer.from('just some text')],
  ])('rejects %s', async (_name, code, file) => {
    const { post, usb, packs, dir, leftovers, audit } = await setup();
    writeFileSync(join(usb, 'bad.kidpack'), file());
    const report = (await post('inspect', { path: 'bad.kidpack' })).body;
    expect(report.canInstall).toBe(false);
    expect(report.issues).toContainEqual(expect.objectContaining({ severity: 'error', code }));
    // Even a rejected pack is named, unless its manifest cannot be read.
    expect(report.pack.slug).toBe(code === 'archive-invalid' ? 'bad' : 'usb-pack');
    expect(await post('install/kidpack', { path: 'bad.kidpack' })).toMatchObject({ status: 422, body: { error: { code } } });
    expect(leftovers()).toEqual([]);
    expect(readdirSync(packs)).toEqual([]);
    expect(existsSync(join(dir, 'evil.txt'))).toBe(false);
    expect(await audit()).not.toContain('usb_kidpack_installed');
  });

  it('accepts a non-commercial license only when the parent says so', async () => {
    const { post, usb } = await setup();
    writeFileSync(join(usb, 'nc.kidpack'), signedPack({}, packManifest('nc-pack', 'CC-BY-NC-SA-4.0')));
    const at = { path: 'nc.kidpack', allowPersonalNonCommercial: true };
    expect((await post('inspect', at)).body.canInstall).toBe(true);
    expect((await post('install/kidpack', at)).status).toBe(200);
  });

  it('never replaces built-in packs or takes over items of other packs', async () => {
    const { post, usb, packs } = await setup();
    writeFileSync(join(usb, 'first.kidpack'), signedPack({}));
    expect((await post('install/kidpack', { path: 'first.kidpack' })).status).toBe(200);
    const stolen = packManifest('thief').replaceAll('thief-item', 'usb-pack-item');
    for (const [manifest, code] of [
      [packManifest('play-starter'), 'pack-conflict'],
      [packManifest('byo-swf'), 'pack-conflict'],
      [packManifest('zim-wiki'), 'pack-conflict'],
      [stolen, 'item-conflict'],
    ] as const) {
      writeFileSync(join(usb, 'bad.kidpack'), signedPack({}, manifest));
      expect((await post('inspect', { path: 'bad.kidpack' })).body).toMatchObject({ canInstall: false, issues: [{ code }] });
      expect(await post('install/kidpack', { path: 'bad.kidpack' })).toMatchObject({ status: 409, body: { error: { code } } });
    }
    expect(readdirSync(packs)).toEqual(['usb-pack']);
  });

  it('moves ZIM files inside a pack to the library', async () => {
    const { post, usb, zims, packs, commands } = await setup({ KIDNET_KIWIX_RELOAD_COMMAND: '/bin/reload' });
    const manifest = JSON.parse(packManifest('wiki-pack'));
    manifest.items = [zimItem('wiki-item', 'wiki_en')];
    writeFileSync(join(usb, 'wiki.kidpack'), signedPack({ 'zims/wiki_en.zim': ZIM }, JSON.stringify(manifest)));
    expect((await post('install/kidpack', { path: 'wiki.kidpack' })).status).toBe(200);
    expect(readFileSync(join(zims, 'wiki_en.zim'))).toEqual(ZIM);
    expect(existsSync(join(packs, 'wiki-pack', 'zims', 'wiki_en.zim'))).toBe(false);
    expect(commands).toEqual([['/bin/reload']]);
  });
});

describe('.zim import', () => {
  const at = { path: 'Vikidia En (2026).zim', title: 'Vikidia', ...RULES };

  it('suggests metadata, installs a wrapper pack and reloads kiwix-serve', async () => {
    const { post, usb, zims, packs, commands, audit, leftovers, parent } = await setup({ KIDNET_KIWIX_RELOAD_COMMAND: '/bin/reload' });
    write(usb, { [at.path]: ZIM });
    expect((await post('inspect', { path: at.path })).body).toEqual({
      kind: 'zim', drive: 'sda1', path: at.path,
      sizeBytes: ZIM.length, requiredBytes: Math.ceil(ZIM.length * 1.25), freeBytes: expect.any(Number), hasSpace: true,
      suggestedZimId: 'Vikidia_En_2026', suggestedTitle: 'Vikidia En (2026)', validMagic: true, issues: [], canInstall: true,
    });

    const { status, body } = await post('install/zim', { ...at, license: 'CC-BY-SA-3.0', attribution: 'Vikidia', summary: '' });
    expect([status, body]).toEqual([200, {
      packId: expect.any(String), slug: 'zim-vikidia-en-2026', zimId: 'Vikidia_En_2026', kiwixReloaded: true,
    }]);
    expect(readFileSync(join(zims, 'Vikidia_En_2026.zim'))).toEqual(ZIM);
    const manifest = kidpackManifestSchema.parse(JSON.parse(readFileSync(join(packs, body.slug, 'manifest.json'), 'utf8')));
    expect(manifest.items[0]).toMatchObject({
      type: 'zim_archive', executionModel: 'kiwix_proxy', zimId: 'Vikidia_En_2026', wing: 'learn', licenseSpdx: 'CC-BY-SA-3.0', ...RULES,
    });
    expect(commands).toEqual([['/bin/reload']]);
    expect(await audit()).toContain('usb_zim_installed');
    expect(leftovers()).toEqual([]);
    expect((await parent.get('/api/admin/content')).body).toContain('zim-vikidia-en-2026');

    // The same archive again is an update, not a second copy.
    expect((await post('install/zim', { ...at, title: 'Newer' })).body.packId).toBe(body.packId);
  });

  it('installs even when kiwix-serve cannot be reloaded', async () => {
    const { post, usb, fail } = await setup({ KIDNET_KIWIX_RELOAD_COMMAND: '/bin/reload' });
    write(usb, { 'a.zim': ZIM });
    fail();
    expect(await post('install/zim', { ...at, path: 'a.zim' })).toMatchObject({ status: 200, body: { kiwixReloaded: false } });
  });

  it('rejects files that are not ZIM archives, and names that clash', async () => {
    const { post, usb, zims, packs } = await setup();
    write(usb, { 'fake.zim': 'ZIP\x04 nope', 'empty.zim': '', 'my_wiki.zim': ZIM, 'my-wiki.zim': ZIM });
    for (const path of ['fake.zim', 'empty.zim']) {
      expect((await post('inspect', { path })).body).toMatchObject({ validMagic: false, canInstall: false, issues: [{ code: 'zim-invalid' }] });
      expect(await post('install/zim', { ...at, path })).toMatchObject({ status: 422, body: { error: { code: 'zim-invalid' } } });
    }
    expect([existsSync(zims), existsSync(packs)]).toEqual([false, false]);
    expect((await post('install/zim', { ...at, path: 'my_wiki.zim' })).status).toBe(200);
    expect((await post('install/zim', { ...at, path: 'my-wiki.zim' })).status).toBe(409);
    expect(readdirSync(zims)).toEqual(['my_wiki.zim']);
  });

  it.each([{ minAge: 12, maxAge: 6 }, { ageTiers: [] }, { ageTiers: [9] }, { title: '' }, { title: 'x'.repeat(49) }])('rejects %j', async (bad) => {
    const { post, usb } = await setup();
    write(usb, { 'a.zim': ZIM });
    expect((await post('install/zim', { ...at, path: 'a.zim', ...bad })).status).toBe(400);
  });
});

describe('bring your own games', () => {
  const FILES = { 'games/Cat_Quest.swf': SWF, 'games/deep/maze.SB3': SB3, 'games/cart.tic': TIC, 'games/micro.wasm': WASM };

  it('inspects a folder and leaves out files that only have the name of a game', async () => {
    const { post, usb } = await setup();
    write(usb, { ...FILES, 'games/fake.swf': 'MZ program', 'games/fake.tic': '\x7fELF', 'games/readme.txt': 'hi' });
    const report = (await post('inspect', { path: 'games' })).body;
    expect(report).toMatchObject({ kind: 'byo', drive: 'sda1', path: 'games', hasSpace: true, canInstall: true });
    expect(report.files.map((file: { path: string }) => file.path).sort()).toEqual(Object.keys(FILES).sort());
    expect(report.files).toContainEqual({
      path: 'games/Cat_Quest.swf', name: 'Cat_Quest.swf', ext: 'swf', itemType: 'ruffle_swf', sizeBytes: SWF.length,
      suggestedSlug: 'byo-cat-quest', suggestedTitle: 'Cat Quest', defaultInputModes: ['mouse', 'keyboard'],
      previewUrl: '/api/admin/usb/preview-shell/swf?drive=sda1&path=games%2FCat_Quest.swf',
    });
    expect((await post('inspect', { path: 'games/cart.tic' })).body.files).toHaveLength(1);
    expect((await post('inspect', { path: 'games/fake.swf' })).body.error.code).toBe('game-invalid');
    expect((await post('inspect', { path: 'games/readme.txt' })).body.error.code).toBe('unsupported_file');
  });

  it('installs a mixed batch, each kind in its own pack with an offline player', async () => {
    const { post, usb, packs, leftovers, audit, signIn, ada } = await setup();
    write(usb, FILES);
    const items = Object.keys(FILES).map((path) => game(path, `Game "${path.at(-1)}" & <more>`));
    const { status, body } = await post('install/byo', { items });
    expect(status, JSON.stringify(body)).toBe(200);
    expect(body).toMatchObject({
      slug: 'byo-swf',
      installedCount: 4,
      packs: [
        { slug: 'byo-swf', packId: expect.any(String) },
        { slug: 'byo-sb3', packId: expect.any(String) },
        { slug: 'byo-tic', packId: expect.any(String) },
        { slug: 'byo-wasm', packId: expect.any(String) },
      ],
    });
    expect(body.items.map((item: { slug: string; itemType: string }) => [item.slug, item.itemType])).toEqual([
      ['byo-cat-quest', 'ruffle_swf'], ['byo-maze', 'scratch_sb3'], ['byo-cart', 'tic80_cart'], ['byo-micro', 'wasm4_cart'],
    ]);
    expect(readdirSync(packs).sort()).toEqual(['byo-sb3', 'byo-swf', 'byo-tic', 'byo-wasm']);
    expect(leftovers()).toEqual([]);
    expect(await audit()).toContain('usb_byo_installed');

    const manifest = kidpackManifestSchema.parse(JSON.parse(readFileSync(join(packs, 'byo-swf/manifest.json'), 'utf8')));
    expect(manifest.items[0]).toMatchObject({
      wing: 'play', genre: 'retro_flash', licenseSpdx: 'BYO-LOCAL', license: 'Bring Your Own Local File',
      attribution: 'Household local game file', inputModes: ['mouse'], ...RULES,
    });
    for (const line of readFileSync(join(packs, 'byo-swf/checksums.sha256'), 'utf8').trim().split('\n')) {
      const [sum, path] = line.split('  ');
      expect(createHash('sha256').update(readFileSync(join(packs, 'byo-swf', path!))).digest('hex')).toBe(sum);
    }

    const child = await signIn('f0:18:98:10:00:02', ada);
    const page = await child.get('/apps/byo-cat-quest/byo-cat-quest/index.html');
    expect(page.statusCode).toBe(200);
    expect(page.body).toContain('content="Game &quot;f&quot; &amp; &lt;more&gt;"');
    expect(page.body).toContain('name="kidnet-cart" content="game.swf"');
    expect(page.body).not.toMatch(/https?:\/\//);
    const assets = [...page.body.matchAll(/(?:href|src)="([^"]+)"/g)].map((match) => match[1]!);
    expect(assets).toHaveLength(3);
    for (const asset of [...assets, 'game.swf', '../runtimes/runtime.js', '../shared/kidnet-session.js']) {
      const url = new URL(asset, 'http://kid.net/apps/byo-cat-quest/byo-cat-quest/index.html').pathname;
      expect((await child.get(url)).statusCode, asset).toBe(200);
    }
    expect((await child.get('/apps/byo-cat-quest/byo-cat-quest/game.swf')).rawPayload).toEqual(SWF);
  });

  it('adds a second batch to the first, and updates a file that is imported again', async () => {
    const { post, usb, packs, parent } = await setup();
    write(usb, { 'a.swf': SWF, 'b/a.swf': Buffer.from('CWS\x06other', 'latin1') });
    const first = (await post('install/byo', { items: [game('a.swf', 'First')] })).body;
    const second = (await post('install/byo', { items: [game('b/a.swf', 'Second')] })).body;
    expect([first.slug, second.packId]).toEqual(['byo-swf', first.packId]);
    expect(second.items).toEqual([{ slug: 'byo-a-2', title: 'Second', itemType: 'ruffle_swf' }]);
    const again = (await post('install/byo', { items: [game('a.swf', 'Renamed')] })).body;
    expect(again.items).toEqual([{ slug: 'byo-a', title: 'Renamed', itemType: 'ruffle_swf' }]);

    const { items } = JSON.parse(readFileSync(join(packs, 'byo-swf/manifest.json'), 'utf8'));
    expect(items.map((item: { slug: string; title: string }) => [item.slug, item.title]).sort()).toEqual([['byo-a', 'Renamed'], ['byo-a-2', 'Second']]);
    expect(readFileSync(join(packs, 'byo-swf/byo-a/game.swf'))).toEqual(SWF);
    expect(readFileSync(join(packs, 'byo-swf/byo-a-2/game.swf')).subarray(0, 3).toString()).toBe('CWS');
    expect((await parent.get('/api/admin/content')).body).toContain('byo-a-2');
  });

  it('keeps the games it had when a later batch fails', async () => {
    const { post, usb, packs, leftovers } = await setup();
    write(usb, { 'a.swf': SWF, 'fake.swf': 'nope' });
    await post('install/byo', { items: [game('a.swf')] });
    expect((await post('install/byo', { items: [game('fake.swf')] })).status).toBe(422);
    expect((await post('install/byo', { items: [game('a.swf'), game('a.swf')] })).status).toBe(400);
    expect((await post('install/byo', { items: [game('a.swf', 'x', { minAge: 10, maxAge: 5 })] })).status).toBe(400);
    expect(existsSync(join(packs, 'byo-swf/byo-a/game.swf'))).toBe(true);
    expect(leftovers()).toEqual([]);
  });

  it('does not let a child open a game file through a sibling game they may play', async () => {
    const { post, usb, signIn, ada } = await setup();
    write(usb, { 'small.swf': SWF, 'teen.swf': Buffer.from('CWS\x06teen', 'latin1') });
    await post('install/byo', {
      items: [game('small.swf'), game('teen.swf', 'Teen', { minAge: 13, maxAge: 18, ageTiers: [4], accessLevelDefault: 'expanded' })],
    });
    const child = await signIn('f0:18:98:10:00:02', ada);
    expect((await child.get('/apps/byo-small/byo-small/game.swf')).statusCode).toBe(200);
    expect((await child.get('/apps/byo-small/byo-teen/game.swf')).statusCode).toBe(403);
    expect((await child.get('/apps/byo-teen/byo-teen/index.html')).statusCode).toBe(403);
  });

  it('copies an installed engine into the pack, from built-in packs only', async () => {
    const { post, usb, packs, parent } = await setup();
    write(usb, { 'a.swf': SWF });
    writePack(packs, 'evil', [manifestItem('evil')], { 'runtimes/engines/ruffle/ruffle.js': 'evil' });
    await post('install/byo', { items: [game('a.swf')] });
    expect(existsSync(join(packs, 'byo-swf/runtimes/engines'))).toBe(false);
    const engineUrl = '/api/admin/usb/preview-runtime/engines/ruffle/ruffle.js';
    expect((await parent.get(engineUrl)).statusCode).toBe(404);

    // Engines mention websites, which must not stop the import.
    write(packs, { 'play-starter/runtimes/engines/ruffle/ruffle.js': 'fetch("https://ruffle.rs")' });
    expect((await post('install/byo', { items: [game('a.swf')] })).status).toBe(200);
    expect(existsSync(join(packs, 'byo-swf/runtimes/engines/ruffle/ruffle.js'))).toBe(true);
    expect((await parent.get(engineUrl)).statusCode).toBe(200);
    expect((await parent.get('/api/admin/usb/preview-runtime/engines/ruffle/..%2F..%2F..%2Fmanifest.json')).statusCode).toBe(400);
  });
});

describe('preview', () => {
  it.each([['swf', SWF, 'application/x-shockwave-flash'], ['sb3', SB3, 'application/x.scratch.sb3'], ['tic', TIC, 'application/octet-stream'], ['wasm', WASM, 'application/wasm']])(
    'streams a .%s file and an opaque-origin preview shell with strict CSP', async (extension, content, type) => {
      const { parent, usb } = await setup();
      const path = `my games/a & "b".${extension}`.replaceAll('"', process.platform === 'win32' ? '' : '"');
      write(usb, { [path]: content });
      const query = `drive=sda1&path=${encodeURIComponent(path)}`;
      const file = await parent.get(`/api/admin/usb/preview?${query}`);
      expect(file.rawPayload).toEqual(content);
      expect(file.headers).toMatchObject({
        'content-type': type,
        'content-disposition': 'attachment',
        'x-content-type-options': 'nosniff',
        'content-security-policy': "sandbox; default-src 'none'; frame-ancestors 'none'",
      });

      const page = await parent.get(`/api/admin/usb/preview-shell/${extension}?${query}`);
      expect(page.headers['content-type']).toContain('text/html');
      expect(page.headers['x-content-type-options']).toBe('nosniff');
      const csp = String(page.headers['content-security-policy']);
      expect(csp).toContain('sandbox allow-scripts');
      expect(csp).not.toContain('allow-same-origin');
      expect(csp).toContain("default-src 'none'");
      expect(csp).toContain('connect-src blob: data:');
      expect(csp).toContain("frame-ancestors 'self'");
      expect(page.body).not.toMatch(/https?:\/\//);
      // Missing runtime handled gracefully without fetching from kid.net.
      expect(page.body).toContain('"engineFiles":[]');
      expect(page.body).toContain('player is not installed yet');
      // Ruffle hardening explicitly disables script access and networking.
      expect(page.body).toContain('allowScriptAccess: false');
      expect(page.body).toContain("allowNetworking: 'none'");
      // Preview runtime assets also enforce strict CSP.
      const css = await parent.get('/api/admin/usb/preview-runtime/runtimes/runtime.css');
      expect(css.statusCode).toBe(200);
      expect(css.headers['content-security-policy']).toBe("sandbox; default-src 'none'; frame-ancestors 'none'");
    },
  );

  it('lists installed engine files for postMessage transfer and rejects fake or non-game files', async () => {
    const { parent, usb, packs } = await setup();
    write(usb, { 'notes.txt': 'secret', 'a.swf': SWF, 'fake.swf': 'MZ executable', 'macho.tic': Buffer.from('feedfacf00000000', 'hex') });
    write(packs, { 'play-starter/runtimes/engines/ruffle/ruffle.js': 'window.RufflePlayer = {};' });

    const page = await parent.get('/api/admin/usb/preview-shell/swf?drive=sda1&path=a.swf');
    expect(page.statusCode).toBe(200);
    expect(page.body).toContain('"engineFiles":["ruffle.js"]');

    expect((await parent.get('/api/admin/usb/preview?drive=sda1&path=notes.txt')).statusCode).toBe(400);
    expect((await parent.get('/api/admin/usb/preview?drive=sda1&path=fake.swf')).statusCode).toBe(422);
    expect((await parent.get('/api/admin/usb/preview-shell/swf?drive=sda1&path=fake.swf')).statusCode).toBe(422);
    expect((await parent.get('/api/admin/usb/preview?drive=sda1&path=macho.tic')).statusCode).toBe(422);
    expect((await parent.get('/api/admin/usb/preview-shell/tic?drive=sda1&path=a.swf')).statusCode).toBe(400);
    expect((await parent.get('/api/admin/usb/preview-shell/exe?drive=sda1&path=a.swf')).statusCode).toBe(400);
    expect((await parent.get('/api/admin/usb/preview-runtime/manifest.json')).statusCode).toBe(404);
  });
});

it('finishes or undoes an install that a power cut interrupted', () => {
  const root = tempDir();
  write(root, {
    '.usb-1/previous/lost/manifest.json': 'old',
    '.usb-1/new/lost/manifest.json': 'half',
    '.usb-2/previous/done/manifest.json': 'old',
    'done/manifest.json': 'new',
  });
  recoverInterruptedInstalls([root, join(root, 'missing')], (error) => expect.unreachable(String(error)));
  expect(readdirSync(root).sort()).toEqual(['done', 'lost']);
  expect(readFileSync(join(root, 'lost/manifest.json'), 'utf8')).toBe('old');
  expect(readFileSync(join(root, 'done/manifest.json'), 'utf8')).toBe('new');
});
