import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  existsSync, mkdirSync, readFileSync, readdirSync, symlinkSync, writeFileSync,
} from 'node:fs';
import { join } from 'node:path';
import { gunzipSync, gzipSync } from 'node:zlib';
import { SPDX_ALLOWLIST } from '@kidnet/shared';
import { describe, expect, it } from 'vitest';
import {
  MAX_THUMBNAIL_BYTES, buildCredits, buildPack, checkLicense, extractPack, scanPack, verifyPack,
} from '../src/index.js';
import { PAGE, archive, manifestJson, rejection, source, tempDir, writeFiles } from './helpers.js';

const sha = (text: string | Buffer) => createHash('sha256').update(text).digest('hex');
const codes = async (dir: string) => (await scanPack(dir)).issues.map((issue) => issue.code);

describe('building', () => {
  it('scans, builds, verifies and extracts an MIT pack', async () => {
    const dir = source();
    expect((await scanPack(dir)).issues).toEqual([]);

    const built = await buildPack(dir, tempDir());
    expect(built.file).toMatch(/tiny-pack-1\.0\.0\.kidpack$/);
    expect(built.manifest.items[0]).toMatchObject({ offlineVerified: true, licenseSpdx: 'MIT' });
    expect((await verifyPack(built.file)).manifest).toEqual(built.manifest);

    const packs = tempDir();
    const installed = await extractPack(built.file, packs);
    expect(installed.dir).toBe(join(packs, 'tiny-pack'));
    expect(readFileSync(join(installed.dir, 'assets/index.html'), 'utf8')).toBe(PAGE);
    expect(readdirSync(packs)).toEqual(['tiny-pack']);
    await verifyPack(installed.dir);
    // The source folder is only read.
    expect(readdirSync(dir).sort()).toEqual(['assets', 'manifest.json']);
  });

  it('gives the same archive for the same input', async () => {
    const dir = source();
    const [first, second] = [await buildPack(dir, tempDir()), await buildPack(dir, tempDir())];
    expect(second.sha256).toBe(first.sha256);
  });

  it('keeps long, unusual and empty files intact', async () => {
    const long = `assets/${'d'.repeat(90)}/${'e'.repeat(90)}/${'f'.repeat(120)}.txt`;
    const files = { [long]: 'deep', 'assets/ünï 100%.txt': 'odd', 'assets/empty.txt': '' };
    const { file } = await buildPack(source({}, files), tempDir());
    const { dir } = await extractPack(file, tempDir());
    for (const [path, text] of Object.entries(files)) {
      expect(readFileSync(join(dir, path), 'utf8')).toBe(text);
    }
  });

  it('writes archives that the system tar can list', async () => {
    const { file } = await buildPack(source(), tempDir());
    const list = spawnSync('tar', ['-tzf', '-'], { input: readFileSync(file), encoding: 'utf8' });
    expect(list.stdout.trim().split(/\r?\n/)).toEqual([
      'manifest.json', 'checksums.sha256', 'CREDITS.json',
      'assets/game.js', 'assets/index.html', 'assets/thumb.png',
    ]);
  });

  it('refuses to replace an installed pack', async () => {
    const { file } = await buildPack(source(), tempDir());
    const packs = tempDir();
    await extractPack(file, packs);
    expect(await rejection(extractPack(file, packs))).toEqual(['archive-invalid']);
    expect(readdirSync(packs)).toEqual(['tiny-pack']);
  });
});

describe('license gate', () => {
  it.each(SPDX_ALLOWLIST)('accepts %s', (license) => {
    expect(checkLicense(license)).toBeNull();
  });

  it('writes a source offer for AGPL-3.0 and EUPL-1.2 and attribution for CC-BY-SA-3.0', async () => {
    const sourceUrl = 'https://example.org/agpl';
    const { file } = await buildPack(source({ licenseSpdx: 'AGPL-3.0', sourceUrl }), tempDir());
    const { dir } = await extractPack(file, tempDir());
    const [entry] = JSON.parse(readFileSync(join(dir, 'CREDITS.json'), 'utf8')).entries;
    expect(entry).toMatchObject({ licenseSpdx: 'AGPL-3.0', attribution: 'Tiny Games', sourceOffer: true });
    expect(entry.notice).toMatch(/source code is available from https:\/\/example\.org\/agpl/);

    const eupl = await buildPack(source({ licenseSpdx: 'EUPL-1.2', sourceUrl: 'https://example.org/jclic' }), tempDir());
    expect(eupl.credits[0]).toMatchObject({ licenseSpdx: 'EUPL-1.2', sourceOffer: true });
    expect(eupl.credits[0]!.notice).toContain('https://example.org/jclic');

    const cc3 = await buildPack(source({ licenseSpdx: 'CC-BY-SA-3.0' }), tempDir());
    expect(cc3.credits[0]).toMatchObject({ licenseSpdx: 'CC-BY-SA-3.0', sourceOffer: false });
    expect(cc3.credits[0]!.notice).toContain('Shared under CC-BY-SA-3.0');
  });

  it('warns when a copyleft item has no source link', async () => {
    const { manifest, issues } = await scanPack(source({ licenseSpdx: 'GPL-3.0', sourceUrl: null }));
    expect(issues).toMatchObject([{ severity: 'warning', code: 'source-url-missing' }]);
    expect(buildCredits(manifest!)[0]!.sourceOffer).toBe(true);
  });

  it('rejects CC-BY-NC-SA-4.0 unless personal use is chosen, at every step', async () => {
    const dir = source({ licenseSpdx: 'CC-BY-NC-SA-4.0' });
    const personal = { allowPersonalNc: true };
    expect(await rejection(buildPack(dir, tempDir()))).toEqual(['license-not-allowed']);
    const { file, credits } = await buildPack(dir, tempDir(), personal);
    expect(credits[0]!.notice).toContain('do not redistribute');
    expect(await rejection(verifyPack(file))).toEqual(['license-not-allowed']);
    expect(await rejection(extractPack(file, tempDir()))).toEqual(['license-not-allowed']);
    await verifyPack(file, personal);
  });

  it.each([
    [undefined, 'license-missing'],
    ['', 'license-missing'],
    ['Proprietary', 'license-not-allowed'],
    ['CC-BY-NC-4.0', 'license-not-allowed'],
  ])('rejects license %j', async (licenseSpdx, code) => {
    expect(await rejection(buildPack(source({ licenseSpdx }), tempDir()))).toEqual([code]);
  });
});

describe('file checks', () => {
  it.each([
    ['assets/run.sh', 'echo hi'],
    ['assets/setup.exe', 'x'],
    ['assets/a.bat', 'x'],
    ['assets/a.cmd', 'x'],
    ['assets/A.PS1', 'x'],
    ['assets/data.bin', Buffer.from('7f454c46020101', 'hex')],
    ['assets/picture.png', Buffer.from('4d5a9000', 'hex')],
    ['assets/helper', '#!/bin/sh\necho hi'],
  ])('rejects the executable %s', async (path, content) => {
    expect(await rejection(buildPack(source({}, { [path]: content }), tempDir()))).toEqual(['executable']);
  });

  it('allows WebAssembly and scripts with a Node shebang', async () => {
    const files = { 'assets/a.wasm': Buffer.from('0061736d01000000', 'hex'), 'assets/b.js': '#!/usr/bin/env node\n' };
    expect(await codes(source({}, files))).toEqual([]);
  });

  it('limits thumbnails to 150 KB', async () => {
    const thumb = (bytes: number) => source({}, { 'assets/thumb.png': Buffer.alloc(bytes, 1) });
    expect(await codes(thumb(MAX_THUMBNAIL_BYTES))).toEqual([]);
    expect(await rejection(buildPack(thumb(MAX_THUMBNAIL_BYTES + 1), tempDir()))).toEqual(['thumbnail-too-large']);
  });

  it('requires the entry file, the thumbnail and a valid manifest', async () => {
    expect(await codes(source({ entryPath: 'assets/no.html', thumbnail: 'no.png' }))).toEqual([
      'file-missing', 'file-missing',
    ]);
    expect(await codes(source({ entryPath: '../outside.html' }))).toEqual(['manifest-invalid']);
    expect(await codes(source({}, { 'manifest.json': '{' }))).toEqual(['manifest-invalid']);
    expect(await codes(tempDir())).toEqual(['manifest-invalid']);
  });

  it('rejects links that leave the pack folder', async () => {
    const outside = writeFiles(tempDir(), { 'secret.txt': 'secret' });
    const dir = source();
    symlinkSync(outside, join(dir, 'assets/link'), 'junction');
    expect(await rejection(buildPack(dir, tempDir()))).toEqual(['unsafe-path']);
  });
});

describe('hostile archives', () => {
  const page = ['assets/index.html', PAGE] as const;

  it.each([
    '../evil.txt', 'assets/../../evil.txt', '/etc/evil', 'C:/evil.txt', '..\\evil.txt',
    'assets/%2e%2e/evil.txt', 'assets/... /evil.txt', 'a\nb.txt',
  ])('rejects the path %j and leaves nothing behind', async (path) => {
    const packs = join(tempDir(), 'packs');
    const file = await archive([['manifest.json', manifestJson()], page, [path, 'evil']]);
    expect(await rejection(verifyPack(file))).toEqual(['unsafe-path']);
    expect(await rejection(extractPack(file, packs))).toEqual(['unsafe-path']);
    expect(readdirSync(packs)).toEqual([]);
    expect(existsSync(join(packs, '../evil.txt'))).toBe(false);
  });

  it.each([
    ['hardlink', '1'],
    ['symlink', '2'],
    ['char device', '3'],
    ['block device', '4'],
    ['FIFO', '6'],
  ])('rejects %s entries (type %s)', async (_label, type) => {
    const file = await archive([['assets/special', '']]);
    const tar = gunzipSync(readFileSync(file));
    tar.write(type, 156);
    tar.write('/etc/passwd', 157);
    let sum = 0;
    for (let i = 0; i < 512; i++) sum += i >= 148 && i < 156 ? 32 : tar[i]!;
    tar.write(`${sum.toString(8).padStart(6, '0')}\0 `, 148);
    writeFileSync(file, gzipSync(tar));
    expect(await rejection(extractPack(file, tempDir()))).toEqual(['unsafe-path']);
  });

  it('stops tar bombs that exceed the size limit or append huge trailing streams', async () => {
    const { file } = await buildPack(source({}, { 'assets/big.bin': Buffer.alloc(16 * 1024, 0) }), tempDir());
    expect(await rejection(verifyPack(file, { maxBytes: 4096 }))).toEqual(['archive-invalid']);
    expect(await rejection(extractPack(file, tempDir(), { maxBytes: 4096 }))).toEqual(['archive-invalid']);

    // Trailing bomb after the tar end-of-archive zero blocks.
    const trailing = Buffer.concat([gunzipSync(readFileSync(file)), Buffer.alloc(128 * 1024, 0)]);
    const bomb = join(tempDir(), 'trailing.kidpack');
    writeFileSync(bomb, gzipSync(trailing));
    expect(await rejection(verifyPack(bomb))).toEqual(['archive-invalid']);
  });

  it('rejects repeated, truncated and unrelated files', async () => {
    expect(await rejection(verifyPack(await archive([page, page])))).toEqual(['unsafe-path']);
    const { file } = await buildPack(source({}, { 'assets/big.bin': Buffer.alloc(50_000, 7) }), tempDir());
    const whole = readFileSync(file);
    writeFileSync(file, whole.subarray(0, whole.length - 200));
    expect(await rejection(verifyPack(file))).toEqual(['archive-invalid']);
    writeFileSync(file, 'not a pack');
    expect(await rejection(verifyPack(file))).toEqual(['archive-invalid']);
    writeFileSync(file, gzipSync('x'.repeat(2000)));
    expect(await rejection(verifyPack(file))).toEqual(['archive-invalid']);
  });

  it('applies the hygiene and license checks to archives it did not build', async () => {
    const evil = '<script src="https://cdn.example.com/x.js"></script>';
    const manifest = manifestJson({ thumbnail: undefined, licenseSpdx: undefined });
    const sums = `${sha(manifest)}  manifest.json\n${sha(evil)}  assets/index.html\n`;
    const file = await archive([
      ['manifest.json', manifest], ['checksums.sha256', sums], ['assets/index.html', evil],
    ]);
    // offlineVerified is missing too, and only a build may add it.
    expect((await rejection(extractPack(file, tempDir()))).sort()).toEqual([
      'external-url', 'license-missing', 'manifest-invalid',
    ]);
  });
});

describe('checksums', () => {
  async function installed() {
    const { file } = await buildPack(source(), tempDir());
    return (await extractPack(file, tempDir())).dir;
  }

  it('rejects an archive whose contents were changed', async () => {
    const dir = await installed();
    const read = (path: string) => [path, readFileSync(join(dir, path), 'utf8')] as const;
    const parts = ['manifest.json', 'checksums.sha256', 'CREDITS.json', 'assets/index.html'].map(read);
    const file = await archive([...parts, ['assets/game.js', 'tampered()'], ['assets/thumb.png', 'x']]);
    expect(await rejection(verifyPack(file))).toEqual(['checksum-mismatch']);
    const packs = tempDir();
    expect(await rejection(extractPack(file, packs))).toEqual(['checksum-mismatch']);
    expect(readdirSync(packs)).toEqual([]);
  });

  it('rejects changed, added and removed files in an installed pack', async () => {
    const dir = await installed();
    writeFileSync(join(dir, 'manifest.json'), `${readFileSync(join(dir, 'manifest.json'), 'utf8')} `);
    expect(await rejection(verifyPack(dir))).toEqual(['checksum-mismatch']);

    const added = await installed();
    mkdirSync(join(added, 'extra'));
    writeFileSync(join(added, 'extra/new.txt'), 'new');
    expect(await rejection(verifyPack(added))).toEqual(['checksum-missing']);

    const missing = await installed();
    const list = readFileSync(join(missing, 'checksums.sha256'), 'utf8');
    writeFileSync(join(missing, 'checksums.sha256'), `${list}${'0'.repeat(64)}  gone.txt\n`);
    expect(await rejection(verifyPack(missing))).toEqual(['file-missing']);
  });

  it('needs a checksum list', async () => {
    const file = await archive([['manifest.json', manifestJson({ thumbnail: undefined })], ['assets/index.html', PAGE]]);
    expect(await rejection(verifyPack(file))).toContain('checksum-missing');
  });
});
