import { readFileSync, readdirSync, symlinkSync } from 'node:fs';
import { join } from 'node:path';
import { createContext, runInContext } from 'node:vm';
import { gzipSync } from 'node:zlib';
import { isAllowedSpdx, slugSchema } from '@kidnet/shared';
import { describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import {
  buildGeoPhotoPack, extractPack, parsePmtilesHeader, scanPack, verifyPack, wrapPmtilesPack,
} from '../src/index.js';
import { run } from '../src/run.js';
import { tempDir, writeFiles } from './helpers.js';

const readJson = (path: string | URL) => JSON.parse(readFileSync(path, 'utf8'));
const text = z.string().trim().min(1);
const schema = z.object({
  slug: slugSchema, title: text, location: text, country: text, continent: text,
  lat: z.number().min(-90).max(90), lon: z.number().min(-180).max(180),
  projection: z.enum(['equirectangular', 'flat']),
  licenseSpdx: z.enum(['CC0-1.0', 'CC-BY-4.0', 'CC-BY-SA-3.0', 'CC-BY-SA-4.0']),
  attribution: text, author: text,
  sourceUrl: z.url().regex(/^https:\/\/commons\.wikimedia\.org\/wiki\/File:.+/),
  clues: z.array(text).length(3), fact: text, kiwixQuery: text,
});
const lock = readJson(new URL('../geo-sources.lock.json', import.meta.url));
const sources = z.array(schema).parse(lock.sources);
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGMQnfEVAAJoAaOyeR3xAAAAAElFTkSuQmCC', 'base64');
const place = { ...sources[0]!, image: 'local/picture.png' };

it('pins distinct, licensed Commons photos on every inhabited continent without catalog collisions', () => {
  expect(lock.schemaVersion).toBe(1);
  expect(sources.length).toBeGreaterThanOrEqual(20);
  expect(new Set(sources.map((s) => s.sourceUrl)).size).toBe(sources.length);
  expect(new Set(sources.map((s) => s.continent))).toEqual(
    new Set(['Africa', 'Asia', 'Europe', 'North America', 'South America', 'Oceania']),
  );
  expect(new Set(sources.map((s) => s.projection))).toEqual(new Set(['flat', 'equirectangular']));
  const used = new Set(['geo-explorer', 'geoscout-3d', 'world-landmarks-3d']);
  for (const file of ['sources.lock.json', 'play-sources.lock.json']) {
    for (const source of readJson(new URL('../' + file, import.meta.url)).sources) used.add(source.slug);
  }
  const packs = new URL('../../../apps/minisites/packs/', import.meta.url);
  const folders = readdirSync(packs, { withFileTypes: true }).filter((d) => d.isDirectory());
  expect(folders.length).toBeGreaterThanOrEqual(8);
  for (const folder of folders) {
    const { pack, items } = readJson(new URL(folder.name + '/manifest.json', packs));
    used.add(pack.slug);
    for (const item of items) used.add(item.slug);
  }
  for (const source of sources) {
    expect(isAllowedSpdx(source.licenseSpdx)).toBe(true);
    expect(used.has(source.slug)).toBe(false);
    used.add(source.slug);
  }
});

async function installed(file: string, allowPersonalNc = false) {
  const options = { allowPersonalNc };
  const { warnings } = await verifyPack(file, options);
  expect(warnings).toEqual([]);
  const { dir } = await extractPack(file, tempDir(), options);
  const { issues, files } = await scanPack(dir, options);
  expect(issues).toEqual([]);
  expect(files.find((f) => f.path === 'thumb.svg')?.size).toBeLessThanOrEqual(150 * 1024);
  for (const { absolute, path } of files) {
    if (/\.(js|css|json|html)$/.test(path)) expect(readFileSync(absolute, 'utf8')).not.toMatch(/https?:\/\//);
  }
  expect(readFileSync(join(dir, 'index.html'), 'utf8')).not.toMatch(/<script(?![^>]*\bsrc=)/);
  return dir;
}

function folder(overrides: Record<string, unknown> = {}) {
  return writeFiles(tempDir(), {
    'locations.json': JSON.stringify({ locations: [{ ...place, ...overrides }] }),
    [place.image]: png,
  });
}

async function cli(cwd: string, ...args: string[]) {
  const lines: string[] = [];
  const log = (s: string) => lines.push(s);
  const code = await run(args, { cwd, out: log, err: log });
  return { code, text: lines.join('\n') };
}

describe('build-geo-pack', () => {
  it('packs both projections, validates image formats and keeps only local references', async () => {
    const locations = [
      place, { ...place, slug: 'second', image: 'two.jpeg', projection: 'equirectangular' },
      { ...place, slug: 'third', image: 'three.webp' }, { ...place, slug: 'fourth', image: 'four.JPG' },
    ];
    const jpeg = Buffer.from('ffd8ffe0', 'hex');
    const input = writeFiles(tempDir(), {
      'locations.json': JSON.stringify(locations), [place.image]: png,
      'two.jpeg': jpeg, 'three.webp': Buffer.from('RIFF1234WEBP'), 'four.JPG': jpeg,
    });
    const result = await buildGeoPhotoPack(input, { outDir: tempDir(), slug: 'mystery', title: 'Our World' });
    expect(result.manifest.items[0]).toMatchObject({ slug: 'mystery', title: 'Our World' });
    const dir = await installed(result.file);
    const data = readJson(join(dir, 'locations.json'));
    expect(data.map((p: { projection: string }) => p.projection)).toEqual(locations.map((p) => p.projection));
    expect(readFileSync(join(dir, data[0].image))).toEqual(png);
    expect(data[0]).not.toHaveProperty('sourceUrl');
    const js = readFileSync(join(dir, 'app.js'), 'utf8');
    expect(js).toContain('/ws/session');
    expect(js).toContain('/kiwix/search?pattern=');
    const putImageData = vi.fn();
    const imageData = () => ({ width: 4, height: 2, data: new Uint8ClampedArray(32) });
    const ctx = {
      beginPath() {}, lineTo() {}, moveTo() {}, stroke() {}, fill() {}, closePath() {}, arc() {},
      save() {}, restore() {}, translate() {}, scale() {}, fillRect() {}, clearRect() {}, drawImage() {},
      createImageData: imageData, getImageData: imageData, putImageData,
    };
    const element = () => ({
      getContext: () => ctx, width: 4, height: 2, textContent: '', hidden: false, disabled: false,
      add() {}, append() {}, replaceChildren() {},
    });
    const nodes = new Map<string, ReturnType<typeof element>>();
    function getElementById(id: string) {
      if (!nodes.has(id)) nodes.set(id, element());
      return nodes.get(id)!;
    }
    const scope = createContext({
      document: { getElementById, createElement: element },
      addEventListener() {}, requestAnimationFrame() {}, cancelAnimationFrame() {}, performance,
      Option: class {}, Image: class { naturalWidth = 4; width = 4; height = 2; },
      fetch: async (url: string) => Response.json(url === './locations.json' ? data : { items: [] }),
    });
    await runInContext(js, scope);
    expect(getElementById('error').textContent).toBe('');
    expect(runInContext('angle({lat:0,lon:179},{lat:0,lon:-179})*6371.0088', scope)).toBeCloseTo(222.39, 1);
    runInContext("image.onload(); for (let i=0;i<3;i++) $('clue').onclick();", scope);
    expect(getElementById('clue').disabled).toBe(true);
    runInContext("pin = place; $('guess').onclick()", scope);
    expect(getElementById('score').textContent).toContain('5000 / 5,000 points');
    expect(getElementById('fact').textContent).toBe(place.fact);
    runInContext("$('next').onclick(); image.onload(); $('mode').onclick()", scope);
    expect(putImageData).toHaveBeenCalledOnce();
    expect(getElementById('places').hidden).toBe(false);
    expect(getElementById('answer').hidden).toBe(false);
  });

  it('preserves strictest ShareAlike SPDX license on mixed redistributable packs', async () => {
    const cc0 = { ...place, slug: 'cc0-place', licenseSpdx: 'CC0-1.0' };
    const input = writeFiles(folder(), { 'locations.json': JSON.stringify([place, cc0]) });
    const result = await buildGeoPhotoPack(input, { outDir: tempDir() });
    expect(result.manifest.items[0]?.licenseSpdx).toBe('CC-BY-SA-4.0');
  });

  it('keeps personal licensing on a mixed pack and enforces the flag at verify time', async () => {
    const restricted = { ...place, slug: 'private', licenseSpdx: 'CC-BY-NC-SA-4.0' };
    const input = writeFiles(folder(), { 'locations.json': JSON.stringify([place, restricted]) });
    const out = tempDir();
    const args = ['build-geo-pack', '.', '--out', out];
    expect(await cli(input, ...args)).toMatchObject({ code: 1, text: expect.stringContaining('--allow-personal-nc') });
    expect((await cli(input, ...args, '--allow-personal-nc')).code).toBe(0);
    const file = join(out, readdirSync(out)[0]!);
    await expect(verifyPack(file)).rejects.toThrow();
    await installed(file, true);
  });

  it.each([
    { licenseSpdx: 'unknown' }, { licenseSpdx: 'BYO-LOCAL' }, { licenseSpdx: '' },
    { image: '../out.png' }, { image: 'C:\\out.png' }, { image: '/out.png' },
    { image: 'missing.png' }, { image: 'local/bad.svg' }, { fact: 'https://outside.example' },
    { lat: -91 }, { lon: 181 }, { title: '' }, { clues: ['one'] }, { projection: 'other' },
  ])('rejects invalid location %j', async (bad) => {
    await expect(buildGeoPhotoPack(folder(bad), { outDir: tempDir(), allowPersonalNc: true })).rejects.toThrow();
  });

  it.each(['jpg', 'jpeg', 'webp', 'png'])('rejects mismatched %s magic', async (ext) => {
    const image = 'bad.' + ext;
    const input = writeFiles(folder({ image }), { [image]: ext === 'png' ? Buffer.from('89504e47', 'hex') : png });
    await expect(buildGeoPhotoPack(input, { outDir: tempDir() })).rejects.toThrow(/magic/);
  });

  it('rejects duplicate IDs, duplicate slugs and escaping directory links', async () => {
    for (const duplicate of [{ ...place, id: 'other' }, { ...place, slug: 'other', id: 'same' }]) {
      const input = writeFiles(folder(), { 'locations.json': JSON.stringify([{ ...place, id: 'same' }, duplicate]) });
      await expect(buildGeoPhotoPack(input, { outDir: tempDir() })).rejects.toThrow(/Duplicate/);
    }
    const input = folder({ image: 'linked/picture.png' });
    symlinkSync(writeFiles(tempDir(), { 'picture.png': png }), join(input, 'linked'), 'junction');
    await expect(buildGeoPhotoPack(input, { outDir: tempDir() })).rejects.toThrow(/inside/);
  });
});

// Single z0 PNG or a gzip-compressed vector archive, including a real root -> leaf indirection.
function atlas(vector = false, json?: string) {
  const header = Buffer.alloc(127);
  header.write('PMTiles');
  header[7] = 3;
  const compressed = (bytes: Buffer) => vector ? gzipSync(bytes) : bytes;
  const metadata = compressed(Buffer.from(json ?? JSON.stringify(vector ?
    { name: 'Paths', vector_layers: [{ id: 'rivers', minzoom: 0, maxzoom: 0 }] } : { name: 'Sky' })));
  const tile = compressed(vector ? Buffer.from('1a0d0a067269766572732880207802', 'hex') : png);
  const leaf = compressed(Buffer.from([1, 0, 1, tile.length, 1]));
  const root = compressed(Buffer.from([1, 0, 0, leaf.length, 1]));
  let offset = header.length;
  for (const [i, section] of [root, metadata, leaf, tile].entries()) {
    header.writeBigUInt64LE(BigInt(offset), 8 + i * 16);
    header.writeBigUInt64LE(BigInt(section.length), 16 + i * 16);
    offset += section.length;
  }
  for (const i of [72, 80, 88]) header.writeBigUInt64LE(1n, i);
  header.set([1, vector ? 2 : 1, vector ? 2 : 1, vector ? 1 : 2], 96);
  header.writeInt32LE(-1800000000, 102);
  header.writeInt32LE(-850000000, 106);
  header.writeInt32LE(1800000000, 110);
  header.writeInt32LE(850000000, 114);
  header.writeInt32LE(-123456789, 119);
  header.writeInt32LE(123456789, 123);
  return Buffer.concat([header, root, metadata, leaf, tile]);
}
function archive(bytes = atlas()) {
  return join(writeFiles(tempDir(), { 'map.pmtiles': bytes }), 'map.pmtiles');
}
function options() {
  return { outDir: tempDir(), slug: 'local-world', title: 'Local World' };
}

describe('parsePmtilesHeader', () => {
  it('reads all sections, counts and E7 coordinates from a subarray', () => {
    const bytes = atlas();
    const h = parsePmtilesHeader(new Uint8Array(bytes.subarray(0, 127)), bytes.length);
    expect(h).toEqual({
      specVersion: 3, rootDirectoryOffset: 127, rootDirectoryLength: 5,
      jsonMetadataOffset: 132, jsonMetadataLength: 14, leafDirectoryOffset: 146, leafDirectoryLength: 5,
      tileDataOffset: 151, tileDataLength: png.length, clustered: true,
      numAddressedTiles: 1, numTileEntries: 1, numTileContents: 1,
      internalCompression: 'none', tileCompression: 'none', tileType: 'png',
      minZoom: 0, maxZoom: 0, minLon: -180, minLat: -85, maxLon: 180, maxLat: 85,
      centerZoom: 0, centerLon: -12.3456789, centerLat: 12.3456789,
    });
    expect(parsePmtilesHeader(Buffer.concat([Buffer.alloc(7), bytes]).subarray(7))).toEqual(h);
  });

  it('rejects truncation, unsupported formats, unsafe integers, overlaps and bad coordinates', () => {
    for (const size of [0, 126, 127, atlas().length - 1]) {
      expect(() => parsePmtilesHeader(atlas().subarray(0, size))).toThrow();
    }
    for (const at of [0, 7, 15, 96, 97, 98, 99, 100]) {
      const bytes = atlas();
      bytes[at] = 255;
      expect(() => parsePmtilesHeader(bytes)).toThrow();
    }
    for (const at of [8, 16, 24, 32, 40, 48, 56, 64]) {
      const bytes = atlas();
      bytes.writeBigUInt64LE(99999n, at);
      expect(() => parsePmtilesHeader(bytes)).toThrow(/outside/);
    }
    const overlap = atlas();
    overlap.writeBigUInt64LE(128n, 24);
    expect(() => parsePmtilesHeader(overlap)).toThrow(/Overlapping/);
    for (const offset of [102, 106, 110, 114, 119, 123]) {
      const bytes = atlas();
      bytes.writeInt32LE(1800000001, offset);
      expect(() => parsePmtilesHeader(bytes)).toThrow(/coordinate/);
    }
  });
});

describe('wrap-pmtiles', () => {
  it.each([[false, false], [true, false], [false, true]])(
    'verifies and runs the packaged viewer (gzip MVT: %s, whole-file server: %s)', async (vector, whole) => {
    const bytes = atlas(vector);
    const result = await wrapPmtilesPack(archive(bytes), {
      ...options(), ...(vector ? { licenseSpdx: 'CC-BY-SA-4.0', attribution: 'River club' } : {}),
    });
    expect(result.manifest.items[0]?.licenseSpdx).toBe(vector ? 'CC-BY-SA-4.0' : 'BYO-LOCAL');
    const dir = await installed(result.file);
    expect(readFileSync(join(dir, 'tiles.pmtiles'))).toEqual(bytes);
    const data = readJson(join(dir, 'pmtiles-meta.json'));
    expect(data.header.tileType).toBe(vector ? 'mvt' : 'png');
    expect(data.metadata.name).toBe(vector ? 'Paths' : 'Sky');
    const js = readFileSync(join(dir, 'viewer.js'), 'utf8');
    expect(js).toContain('/ws/session');

    const drawImage = vi.fn();
    const ctx = { fillRect() {}, strokeRect() {}, fillText() {}, drawImage };
    const element = () => ({ getContext: () => ctx, width: 1200, height: 620, textContent: '' });
    const nodes = new Map<string, ReturnType<typeof element>>();
    function getElementById(id: string) {
      if (!nodes.has(id)) nodes.set(id, element());
      return nodes.get(id)!;
    }
    const ranges: string[] = [];
    const fetch = async (url: string, init?: { headers: { Range: string } }) => {
      if (url === './pmtiles-meta.json') return Response.json(data);
      if (url !== './tiles.pmtiles') return Response.json({ items: [] });
      const range = init!.headers.Range;
      ranges.push(range);
      if (whole) return new Response(bytes, { headers: { 'Content-Length': String(bytes.length) } });
      const [, start, end] = /^bytes=(\d+)-(\d+)$/.exec(range)!;
      return new Response(bytes.subarray(Number(start), Number(end) + 1), {
        status: 206, headers: { 'Content-Range': `bytes ${start}-${end}/${bytes.length}` },
      });
    };
    const scope = createContext({
      document: { getElementById }, addEventListener() {}, fetch, Blob, DecompressionStream,
      createImageBitmap: async (blob: Blob) => Buffer.from(await blob.arrayBuffer()),
    });
    await runInContext(js, scope);
    expect(getElementById('error').textContent).toBe('');
    expect(runInContext('[tileId(1,0,0),tileId(1,0,1),tileId(1,1,1),tileId(1,1,0)]', scope))
      .toEqual([1n, 2n, 3n, 4n]);
    expect(runInContext('decodeDirectory([2,5,4,3,1,8,6,1,0])', scope)).toEqual([
      { id: 5n, run: 3n, length: 8, offset: 0 }, { id: 9n, run: 1n, length: 6, offset: 8 },
    ]);
    if (vector) {
      expect(getElementById('layers').textContent).toContain('rivers');
      expect(ranges).toEqual([]);
      // Also exercise gzip lookup independently of the vector inspector.
      await runInContext('tile(0n)', scope);
    } else {
      await vi.waitFor(() => expect(drawImage).toHaveBeenCalled());
      expect(drawImage.mock.calls[0]![0]).toEqual(png);
    }
    expect(ranges).toHaveLength(whole ? 1 : 3);
    if (!whole) expect(ranges[2]).toBe(`bytes=${data.header.tileDataOffset}-${bytes.length-1}`);
  });

  it('blocks invalid options, corrupt headers, invalid or oversized metadata and remote links', async () => {
    for (const bad of [{ slug: '../bad' }, { title: 'a'.repeat(49) }, { title: ' ' },
      { licenseSpdx: 'CC-BY-NC-SA-4.0' }, { licenseSpdx: 'unknown' }, { attribution: 'https://remote.example' }]) {
      await expect(wrapPmtilesPack(archive(), { ...options(), ...bad })).rejects.toThrow();
    }
    for (const bytes of [atlas().subarray(0, 130), atlas(true, 'x'), atlas(false, 'null'),
      atlas(false, '{"url":"https://remote.example"}'), atlas(true, JSON.stringify({ s: 'x'.repeat(4194304) }))]) {
      await expect(wrapPmtilesPack(archive(bytes), options())).rejects.toThrow();
    }
  });
});

it('documents both commands and rejects missing or incompatible flags', async () => {
  const cwd = tempDir();
  for (const command of ['build-geo-pack', 'wrap-pmtiles']) {
    expect(await cli(cwd, command, '--help')).toMatchObject({ code: 0, text: expect.stringContaining(command) });
    for (const args of [[], ['.'], ['--out', '.'], ['.', '.', '--out', '.'], ['.', '--out', '.', '--dry-run']]) {
      expect((await cli(cwd, command, ...args)).code).toBe(2);
    }
  }
  const args = ['wrap-pmtiles', archive(), '--out', '.', '--slug', 'sky'];
  expect((await cli(cwd, ...args)).code).toBe(2);
  expect((await cli(cwd, ...args, '--title', 'Sky', '--allow-personal-nc')).code).toBe(2);
  expect((await cli(cwd, ...args, '--title', 'Sky', '--attribution', 'Team', '--license-spdx', 'CC-BY-4.0')).code).toBe(0);
  expect((await cli(cwd, 'build-geo-pack', '.', '--out', '.', '--license-spdx', 'MIT')).code).toBe(2);
});
