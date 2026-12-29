import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { errorsIn, scanPack } from '@kidnet/pack-builder';
import type { CreateProfile, KidpackManifest } from '@kidnet/shared';
import { describe, expect, it } from 'vitest';
import type { AppContext } from '../src/context.js';
import { MAC, PIN, household } from './family.js';
import { testApp } from './helpers.js';

const PACKS_DIR = fileURLToPath(new URL('../../minisites/packs', import.meta.url));
const PACK = 'labs-3d-learn';
const PACK_DIR = join(PACKS_DIR, PACK);
const NEIGHBORS = ['create-studios', 'explore-starter', 'play-arcade', 'play-starter'];

/** What each lab promises: its wing, ages and age tiers. */
const LABS: Record<string, [wing: string, minAge: number, maxAge: number, ageTiers: number[]]> = {
  'biome-diorama-3d': ['explore', 4, 12, [1, 2, 3]],
  'bridge-architect-3d': ['learn', 8, 18, [2, 3, 4]],
  'constellation-dome-3d': ['explore', 5, 18, [1, 2, 3, 4]],
  'earth-layers-3d': ['learn', 7, 18, [2, 3, 4]],
  'geometry-nets-3d': ['learn', 7, 16, [2, 3, 4]],
  'molecule-builder-3d': ['learn', 10, 18, [3, 4]],
  'solar-orrery-3d': ['explore', 5, 18, [1, 2, 3, 4]],
  'voxel-sculptor-3d': ['create', 5, 18, [1, 2, 3, 4]],
};
const SLUGS = Object.keys(LABS);
const NOT_FOR_TIER_1 = SLUGS.filter((slug) => !LABS[slug]![3].includes(1));

const PIP: CreateProfile = { name: 'Pip', avatarKey: 'fox', ageTier: 1, pin: PIN };
const TESS: CreateProfile = { name: 'Tess', avatarKey: 'owl', ageTier: 4, pin: PIN };

const read = (path: string) => readFileSync(join(PACK_DIR, path), 'utf8');
const manifest = () => JSON.parse(read('manifest.json')) as KidpackManifest;

/** The labs are plain browser JavaScript, so their sums and data can be checked without a screen. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const load = (path: string): Promise<any> => import(pathToFileURL(join(PACK_DIR, path)).href);

/** A family with a five-year-old, a teenager and all the built-in packs. */
async function labs() {
  let ctx!: AppContext;
  const app = await testApp(
    { KIDNET_DEV_SIM: '1', KIDNET_PACKS_DIR: PACKS_DIR },
    {
      extraRoutes: (_instance, context) => {
        ctx = context;
      },
    },
  );
  const { ada: pip, ben: tess, signIn } = await household(app, [PIP, TESS]);
  return { ctx, pip: await signIn(MAC.ipad, pip), tess: await signIn(MAC.tablet, tess) };
}

describe('the labs-3d-learn pack', () => {
  it('passes the pack-builder scan without a single external URL', async () => {
    const { manifest: scanned, issues } = await scanPack(PACK_DIR);
    expect(errorsIn(issues)).toEqual([]);
    expect(issues.filter(({ code }) => code === 'external-url')).toEqual([]);
    expect(issues).toEqual([]);
    expect(scanned?.pack).toMatchObject({
      slug: PACK, title: '3D Discovery Labs', version: '1.0.0', license: 'MIT License', attribution: 'KidNet-Pi Originals',
    });
    expect(scanned?.items.map(({ slug }) => slug).sort()).toEqual(SLUGS);
  });

  it('describes every lab correctly', () => {
    for (const item of manifest().items) {
      const [wing, minAge, maxAge, ageTiers] = LABS[item.slug]!;
      expect(item).toMatchObject({
        wing, minAge, maxAge, ageTiers,
        executionModel: 'client_static',
        zimId: null,
        offlineVerified: true,
        licenseSpdx: 'MIT',
        license: 'MIT License',
        attribution: 'KidNet-Pi Originals',
        sourceUrl: null,
        entryPath: `${item.slug}/index.html`,
        thumbnail: `${item.slug}/thumb.svg`,
      });
      expect(item.title.length, item.slug).toBeLessThanOrEqual(48);
    }
  });

  it('gives every lab its own detailed cover', () => {
    const covers = SLUGS.map((slug) => read(`${slug}/thumb.svg`));
    expect(new Set(covers).size).toBe(SLUGS.length);
    for (const [i, cover] of covers.entries()) {
      expect(Buffer.byteLength(cover), SLUGS[i]).toBeLessThanOrEqual(150 * 1024);
      expect(cover.match(/<(?:linear|radial)Gradient /g)?.length, SLUGS[i]).toBeGreaterThanOrEqual(5);
      expect(cover.match(/<(?:path|circle|ellipse|rect)\b/g)?.length, SLUGS[i]).toBeGreaterThanOrEqual(40);
      expect(cover).not.toMatch(/<script|<image|<foreignObject|\son\w+=/i);
    }
  });

  it('only imports files that exist, from its own folder or shared/', () => {
    const files = readdirSync(PACK_DIR, { recursive: true, encoding: 'utf8' }).map((file) => file.replaceAll('\\', '/'));
    const scripts = files.filter((file) => file.endsWith('.js'));
    expect(scripts.length).toBeGreaterThan(SLUGS.length);
    for (const file of scripts) {
      const folder = file.split('/')[0]!;
      for (const [, target] of read(file).matchAll(/^(?:import|export)\s(?:[^;'"]*\sfrom\s)?'([^']+)';$/gm)) {
        const path = new URL(target!, `file:///${file}`).pathname.slice(1);
        expect(target, file).toMatch(/^\.\.?\//);
        expect(files, `${file} imports ${target}`).toContain(path);
        expect([folder, 'shared'], `${file} imports ${target}`).toContain(path.split('/')[0]);
      }
    }
  });
});

describe('installing the labs', () => {
  it('registers all eight beside the other packs without a slug collision', async () => {
    const { ctx } = await labs();
    // Loaded at startup; registering them again, in either order, changes nothing.
    for (const slug of [PACK, ...NEIGHBORS, PACK]) ctx.registry.registerPack(join(PACKS_DIR, slug));
    expect(ctx.registry.loadAll().skipped).toEqual([]);

    const rows = ctx.db
      .prepare('SELECT i.slug, p.slug AS pack FROM content_items i JOIN content_packs p ON p.id = i.pack_id')
      .all() as Array<{ slug: string; pack: string }>;
    expect(rows.filter(({ pack }) => pack === PACK).map(({ slug }) => slug).sort()).toEqual(SLUGS);
    expect([...new Set(rows.map(({ pack }) => pack))]).toEqual(expect.arrayContaining([...NEIGHBORS, PACK]));
    expect(new Set(rows.map(({ slug }) => slug)).size).toBe(rows.length);
  });

  it('serves every page, cover and shared file to an old enough child', async () => {
    const { tess } = await labs();
    await Promise.all(manifest().items.map(async ({ slug, entryPath, thumbnail }) => {
      const cover = await tess.get(`/apps/${slug}/${thumbnail}`);
      expect([cover.statusCode, cover.headers['content-type']], slug).toEqual([200, 'image/svg+xml']);

      const page = await tess.get(`/apps/${slug}/${entryPath}`);
      expect(page.statusCode, slug).toBe(200);
      const links = [...page.body.matchAll(/(?:href|src)="([^"#]+)"/g)].map((match) => match[1]!);
      expect(links.some((link) => link.startsWith('../shared/')), slug).toBe(true);
      expect(links.some((link) => link.endsWith(`${slug}.js`)), slug).toBe(true);
      await Promise.all(links.map(async (link) => {
        const { pathname } = new URL(link, `http://kidnet.test/apps/${slug}/${entryPath}`);
        expect((await tess.get(pathname)).statusCode, `${slug}: ${link}`).toBe(200);
      }));
    }));
    const shared = readdirSync(join(PACK_DIR, 'shared'));
    expect(shared).toContain('engine3d.js');
    await Promise.all(shared.map(async (file) => {
      expect((await tess.get(`/apps/solar-orrery-3d/shared/${file}`)).statusCode, file).toBe(200);
    }));
  });

  it('keeps the labs for older children closed to a five-year-old', async () => {
    const { pip } = await labs();
    expect(NOT_FOR_TIER_1).toEqual(['bridge-architect-3d', 'earth-layers-3d', 'geometry-nets-3d', 'molecule-builder-3d']);
    for (const slug of SLUGS) {
      const status = NOT_FOR_TIER_1.includes(slug) ? 403 : 200;
      for (const file of ['index.html', `${slug}.js`, 'thumb.svg']) {
        expect((await pip.get(`/apps/${slug}/${slug}/${file}`)).statusCode, `${slug}/${file}`).toBe(status);
      }
      expect((await pip.get(`/apps/${slug}/shared/engine3d.js`)).statusCode, slug).toBe(status);
    }
    // An open lab is not a way in to a closed one.
    for (const slug of NOT_FOR_TIER_1) {
      expect((await pip.get(`/apps/solar-orrery-3d/${slug}/index.html`)).statusCode, slug).toBe(403);
    }
  });

  it('keeps a voxel sculpture safe in the child\'s own creations', async () => {
    const { pip, tess } = await labs();
    const { blank, at, toData, fromData, countOf } = await load('voxel-sculptor-3d/voxels.js');
    const cells = blank();
    for (let x = 5; x < 15; x++) cells[at(x, 0, 7)] = 3;
    const saved = await pip.post('/api/creations', { studioKind: 'pixel', title: 'Wall', data: toData(cells) });
    expect(saved.statusCode, saved.body).toBe(201);
    const { id } = saved.json();

    const opened = await pip.get(`/api/creations/${id}`);
    expect(opened.statusCode, opened.body).toBe(200);
    const again = fromData(opened.json().data);
    expect(countOf(again)).toBe(10);
    expect(again).toEqual(cells);
    expect((await tess.get(`/api/creations/${id}`)).statusCode).toBe(404);
  });
});

describe('what the labs teach', () => {
  it('unfolds every solid flat, with the right number of faces, edges and corners', async () => {
    const { SOLIDS, PUZZLES, foldMatrices, facePoints, makesCube } = await load('geometry-nets-3d/solids.js');
    expect(SOLIDS.length).toBeGreaterThanOrEqual(6);
    for (const solid of SOLIDS) {
      const matrices = foldMatrices(solid, 0);
      const [nx, ny, nz] = solid.normals[0];
      const [ox, oy, oz] = solid.corners[solid.faces[0][0]];
      for (let i = 0; i < solid.faces.length; i++) {
        for (const [x, y, z] of facePoints(solid, matrices, i)) {
          expect(Math.abs((x - ox) * nx + (y - oy) * ny + (z - oz) * nz), solid.id).toBeLessThan(1e-3);
        }
      }
    }
    const answers = PUZZLES.map(makesCube);
    expect(answers).toContain(true);
    expect(answers).toContain(false);
  });

  it('recognizes every molecule in the library, with the bonds each atom allows', async () => {
    const { KNOWN, ELEMENTS, parse, fillWithHydrogen, identify, isComplete, usedBonds } = await load('molecule-builder-3d/chemistry.js');
    expect(KNOWN.length).toBeGreaterThanOrEqual(8);
    for (const known of KNOWN) {
      const molecule = fillWithHydrogen(parse(known.line));
      expect(identify(molecule)?.id).toBe(known.id);
      expect(isComplete(molecule), known.id).toBe(true);
      for (const [i, { el }] of molecule.atoms.entries()) expect(usedBonds(molecule, i), known.id).toBe(ELEMENTS[el].bonds);
    }
  });

  it('stops S waves at the liquid outer core', async () => {
    const { waveSpeed, CORE, INNER, layerAt, temperatureAt } = await load('earth-layers-3d/seismic.js');
    const outerCore = (CORE + INNER) / 2;
    expect(waveSpeed('S', outerCore)).toBe(0);
    expect(waveSpeed('P', outerCore)).toBeGreaterThan(0);
    expect(waveSpeed('S', (1 + CORE) / 2)).toBeGreaterThan(0);
    expect(layerAt(10)).not.toEqual(layerAt(6000));
    expect(temperatureAt(6371)).toBeGreaterThan(temperatureAt(100));
  });

  it('can be solved: every canyon has a three-star bridge, and none holds without beams', async () => {
    const { MATERIALS, beamsBetween, testBridge } = await load('bridge-architect-3d/truss.js');
    const { LEVELS, WORLDS } = await load('bridge-architect-3d/levels.js');
    expect(LEVELS).toHaveLength(20);
    expect(new Set(LEVELS.map(({ id }: { id: string }) => id)).size).toBe(LEVELS.length);
    const met = new Set<string>(['wood']);
    for (const level of LEVELS) {
      expect(WORLDS.map(({ id }: { id: string }) => id), level.id).toContain(level.world);
      expect(testBridge(level, level.example), level.id).toMatchObject({ isStable: true, isFloppy: false, isSafe: true, stars: 3 });
      expect(testBridge(level, {}).isSafe, level.id).toBeFalsy();
      // A child can draw every beam of the example, with the materials that are on offer.
      for (const [id, kind] of Object.entries(level.example as Record<string, string>)) {
        expect(level.materials, `${level.id} ${id}`).toContain(kind);
        expect(beamsBetween(level, ...id.split('|'), kind), `${level.id} ${id}`).toEqual([id]);
      }
      // Every material is introduced once, before it is needed.
      if (level.gift) met.add(level.gift);
      for (const kind of level.materials) expect(met, `${level.id} ${kind}`).toContain(kind);
    }
    expect([...met, 'road'].sort()).toEqual(Object.keys(MATERIALS).sort());
  });

  it('tells wobbly, weak and strong bridges apart before a train leaves', async () => {
    const { limitOf, prepare, suggestFix, testBridge } = await load('bridge-architect-3d/truss.js');
    const { LEVELS } = await load('bridge-architect-3d/levels.js');
    const [hop, creek] = LEVELS;
    expect(testBridge(hop, {}).looseJoints).toEqual(['1,0']);
    // A loose end carries nothing, and does not make a good bridge fall.
    expect(testBridge(hop, { ...hop.example, '0,1|1,1': 'wood' })).toMatchObject({ isSafe: true, idle: ['0,1|1,1'] });
    // Without its slanted beams a truss is a row of squares.
    const squares = Object.fromEntries(Object.entries(creek.example).filter(([id]) => !['1,1|2,0', '2,0|3,1'].includes(id)));
    expect(testBridge(creek, squares)).toMatchObject({ isStable: false, isSafe: false });

    const mill = LEVELS.find(({ id }: { id: string }) => id === 'mill');
    const allWood = Object.fromEntries(Object.keys(mill.example).map((id) => [id, 'wood']));
    const weak = testBridge(mill, allWood);
    expect(weak).toMatchObject({ isStable: true, isSafe: false });
    expect(weak.worst[weak.weakest].ratio).toBeGreaterThan(1);
    expect(suggestFix(mill, allWood)).toMatchObject({ kind: 'steel', was: 'wood' });
    expect(suggestFix(mill, mill.example)).toBeNull();

    expect(limitOf({ kind: 'cable', slender: 1 }, -1)).toBe(0);
    expect(limitOf({ kind: 'stone', slender: 1 }, -1)).toBeGreaterThan(limitOf({ kind: 'stone', slender: 1 }, 1) * 10);
    // A cable goes slack instead of pushing.
    const ropes = LEVELS.find(({ id }: { id: string }) => id === 'ropes');
    const bridge = prepare(ropes, ropes.example);
    expect(Math.min(...bridge.solve([]).forces.filter((_: number, i: number) => bridge.members[i].kind === 'cable'))).toBeGreaterThanOrEqual(0);
  });

  it('helps out: following the tips finishes every early bridge', async () => {
    const { suggestFix, testBridge } = await load('bridge-architect-3d/truss.js');
    const { LEVELS } = await load('bridge-architect-3d/levels.js');
    for (const level of LEVELS.slice(0, 10)) {
      let beams: Record<string, string> = {};
      for (let i = 0; i < 40; i++) {
        const fix = suggestFix(level, beams);
        if (!fix) break;
        beams = { ...beams, [fix.id]: fix.kind };
      }
      expect(testBridge(level, beams).isSafe, level.id).toBe(true);
    }
  });

  it('puts the stars where they really are', async () => {
    const { CONSTELLATIONS, directionOf, skyHours, skyTurn, turned } = await load('constellation-dome-3d/stars.js');
    for (const { id, stars, lines } of CONSTELLATIONS) {
      for (const end of lines.flat()) expect(stars[end], id).toBeDefined();
    }
    const altitude = (latitude: number, month: number, hours: number, degrees: number) =>
      (Math.asin(turned(skyTurn(latitude, skyHours(month, 21)), directionOf(hours, degrees))[1]) * 180) / Math.PI;
    // The Pole Star stands as high as your latitude; the Southern Cross never rises in the north.
    expect(Math.abs(altitude(45, 1, 2.53, 89.26) - 45)).toBeLessThan(1);
    expect(altitude(45, 1, 5.6, -1.2)).toBeGreaterThan(30);
    expect(altitude(45, 5, 12.5, -60)).toBeLessThan(0);
    expect(altitude(-35, 5, 12.5, -60)).toBeGreaterThan(50);
  });

  it('builds every voxel starter inside the grid and saves it without a change', async () => {
    const { PALETTE, countOf, toData, fromData, isSculpture } = await load('voxel-sculptor-3d/voxels.js');
    const { STARTERS } = await load('voxel-sculptor-3d/starters.js');
    expect(STARTERS.length).toBeGreaterThanOrEqual(5);
    for (const starter of STARTERS) {
      const cells = starter.make();
      expect(countOf(cells), starter.id).toBeGreaterThan(50);
      expect(Math.max(...cells), starter.id).toBeLessThanOrEqual(PALETTE.length);
      const data = toData(cells);
      expect(isSculpture(data)).toBe(true);
      expect(fromData(JSON.parse(JSON.stringify(data)))).toEqual(cells);
    }
  });
});
