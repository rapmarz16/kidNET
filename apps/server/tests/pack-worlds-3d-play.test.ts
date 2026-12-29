import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { errorsIn, scanPack } from '@kidnet/pack-builder';
import { isAllowedSpdx, type KidpackManifest } from '@kidnet/shared';
import { describe, expect, it } from 'vitest';
import type { AppContext } from '../src/context.js';
import { ADA, BEN, MAC, household } from './family.js';
import { testApp } from './helpers.js';

const PACKS_DIR = fileURLToPath(new URL('../../minisites/packs', import.meta.url));
const SLUG = 'worlds-3d-play';
const PACK_DIR = join(PACKS_DIR, SLUG);
const OTHER_PACKS = ['create-studios', 'explore-starter', 'play-arcade', 'play-starter'];
const { items }: KidpackManifest = JSON.parse(readFileSync(join(PACK_DIR, 'manifest.json'), 'utf8'));
const slugs = items.map(({ slug }) => slug);

const GUIDED = ['marble-sky-run-3d', 'voxel-island-quest-3d', 'mini-golf-meadow-3d', 'dino-fossil-dig-3d'];
const FOR_OLDER = ['nebula-racer-3d', 'crystal-maze-3d', 'stack-towers-3d', 'cubic-puzzle-3d'];

const urlOf = (item: { slug: string }, path: string) => `/apps/${item.slug}/${path}`;

/** A household with a guided five-year-old, a standard five-year-old and a twelve-year-old. */
async function arcade() {
  let ctx!: AppContext;
  const app = await testApp(
    { KIDNET_DEV_SIM: '1', KIDNET_PACKS_DIR: PACKS_DIR },
    {
      extraRoutes: (_instance, context) => {
        ctx = context;
      },
    },
  );
  const family = await household(app, [
    { ...ADA, name: 'Mia', ageTier: 1, accessLevel: 'guided' },
    { ...ADA, name: 'Leo', ageTier: 1, accessLevel: 'standard' },
    { ...BEN, ageTier: 3, accessLevel: 'standard' },
  ]);
  const [mia, leo, ben] = family.setup.profiles.map(({ id }) => id) as [string, string, string];
  return {
    ctx,
    family,
    guided: await family.signIn(MAC.ipad, mia),
    young: await family.signIn(MAC.tablet, leo),
    older: await family.signIn(MAC.visitor, ben, '5678'),
  };
}

// The games are plain browser modules without types.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const load = (path: string): Promise<any> => import(pathToFileURL(join(PACK_DIR, path)).href);

describe('the worlds-3d-play pack', () => {
  it('is clean, licensed and works offline', async () => {
    const { issues, manifest } = await scanPack(PACK_DIR);
    expect(errorsIn(issues)).toEqual([]);
    expect(issues.filter(({ code }) => code === 'external-url')).toEqual([]);
    expect(manifest!.items).toHaveLength(8);
    expect(items.every((item) => item.offlineVerified && isAllowedSpdx(item.licenseSpdx))).toBe(true);
  });

  it('has a cover for every game that is small enough and draws nothing from elsewhere', () => {
    for (const { slug } of items) {
      const cover = readFileSync(join(PACK_DIR, slug, 'thumb.svg'), 'utf8');
      expect(cover.length, slug).toBeLessThanOrEqual(150 * 1024);
      expect(cover, slug).toMatch(/^<svg [^>]*role="img" aria-label="[^"]+"/);
      expect(cover, slug).not.toMatch(/<image|<script|href=/);
    }
  });

  it('keeps every game in its own folder, next to the shared engine', () => {
    const folders = readdirSync(PACK_DIR).filter((name) => statSync(join(PACK_DIR, name)).isDirectory());
    expect(folders.sort()).toEqual([...slugs, 'shared'].sort());
    for (const item of items) {
      expect(item.entryPath).toBe(`${item.slug}/index.html`);
      expect(item.thumbnail).toBe(`${item.slug}/thumb.svg`);
    }
  });
});

describe('the worlds-3d-play pack in the catalog', () => {
  it('registers all eight games without taking a slug from another pack', async () => {
    const { ctx } = await arcade();
    ctx.registry.registerPack(PACK_DIR);
    expect(slugs).toHaveLength(8);
    expect(new Set(slugs).size).toBe(8);
    for (const slug of slugs) expect(ctx.content.findBySlug(slug)?.wing, slug).toBe('play');
    for (const other of OTHER_PACKS) {
      const manifest: KidpackManifest = JSON.parse(readFileSync(join(PACKS_DIR, other, 'manifest.json'), 'utf8'));
      expect(manifest.items.map(({ slug }) => slug).filter((slug) => slugs.includes(slug)), other).toEqual([]);
      // Every pack is loaded together here, so the others must still be complete.
      for (const { slug } of manifest.items) expect(ctx.content.findBySlug(slug), slug).toBeTruthy();
    }
  });

  it('serves every page, cover and shared module to a child who may play', async () => {
    const { older } = await arcade();
    const shared = readdirSync(join(PACK_DIR, 'shared'));
    expect(shared).toEqual(expect.arrayContaining(['engine3d.js', 'kidnet-3d.js', 'soft3d.js', 'ui3d.css']));
    for (const item of items) {
      const page = await older.get(urlOf(item, item.entryPath!));
      expect(page.statusCode, item.slug).toBe(200);
      expect(page.headers['content-type']).toContain('text/html');
      const cover = await older.get(urlOf(item, item.thumbnail!));
      expect([cover.statusCode, cover.headers['content-type']], item.slug).toEqual([200, expect.stringContaining('image/svg+xml')]);
      // Everything the page asks for, with paths as the browser works them out.
      const links = [...page.body.matchAll(/(?:src|href)="([^"]+)"/g)].map(([, link]) => link!);
      expect(links).toEqual(expect.arrayContaining(['../shared/ui3d.css', `${item.slug}.js`]));
      for (const link of links) {
        const { pathname } = new URL(link, `http://kidnet.local${urlOf(item, item.entryPath!)}`);
        expect((await older.get(pathname)).statusCode, pathname).toBe(200);
      }
      for (const file of shared) expect((await older.get(urlOf(item, `shared/${file}`))).statusCode, file).toBe(200);
    }
  });

  it('keeps games for older children away from the youngest', async () => {
    const { guided, young } = await arcade();
    for (const item of items) {
      const isForAll = GUIDED.includes(item.slug);
      expect(FOR_OLDER.includes(item.slug), item.slug).toBe(!isForAll);
      const url = urlOf(item, item.entryPath!);
      expect((await guided.get(url)).statusCode, item.slug).toBe(isForAll ? 200 : 403);
      expect((await young.get(url)).statusCode, item.slug).toBe(isForAll ? 200 : 403);
      if (!isForAll) expect((await guided.get(urlOf(item, item.thumbnail!))).statusCode, item.slug).toBe(403);
    }
  });

  it('saves scores for the games', async () => {
    const { older } = await arcade();
    for (const slug of slugs) {
      const saved = await older.post(`/api/arcade/scores/${slug}`, { score: 120, meta: { level: 'First' } });
      expect(saved.statusCode, saved.body).toBeLessThan(300);
      expect(saved.json().personalBest.score).toBe(120);
    }
  });
});

describe('the levels of the 3D games', () => {
  it('has twelve cubes that start unlit and can each be solved with the mirrors given', async () => {
    const { PUZZLES } = await load('cubic-puzzle-3d/puzzles.js');
    const { readCube, trace } = await load('cubic-puzzle-3d/circuit.js');
    expect(PUZZLES).toHaveLength(12);
    for (const { name, faces, answer, mirrors } of PUZZLES) {
      const cube = readCube(faces);
      expect(trace(cube).isSolved, name).toBe(false);
      expect(answer, name).toHaveLength(cube.turning.length);
      const states = cube.tiles.map(({ state }: { state: string }) => state);
      let used = 0;
      cube.turning.forEach(({ index, kind }: { index: number; kind: string }, i: number) => {
        states[index] = answer[i].replace('.', '');
        if (kind === 'socket' && states[index]) used += 1;
      });
      expect(trace(cube, states).isSolved, name).toBe(true);
      expect(used, name).toBeLessThanOrEqual(mirrors);
    }
  });

  it('bends light round the edges of the cube, and back to where it began', async () => {
    const { next, readCube } = await load('cubic-puzzle-3d/circuit.js');
    const cube = readCube(Array.from({ length: 6 }, () => ['...', '...', '...']));
    for (const tile of cube.tiles) {
      for (const start of [tile.u, tile.v]) {
        let here = { tile, way: start };
        const faces = new Set<number>();
        for (let i = 0; i < 12; i++) {
          here = next(cube, here.tile, here.way);
          faces.add(here.tile.face);
        }
        expect(here.tile).toBe(tile);
        expect(faces.size).toBe(4);
      }
    }
  });

  it('lets a child reach everything on every voxel island, from anywhere they can land', async () => {
    const { ISLANDS, reachable } = await load('voxel-island-quest-3d/islands.js');
    expect(ISLANDS).toHaveLength(4);
    ISLANDS.forEach((island: Record<string, number[][]> & { start: number[]; portal: number[] }, i: number) => {
      for (const from of [island.start, ...island.pads!.map((pad) => pad[1])]) {
        const canReach = reachable(i, from);
        const goals = [...island.crystals!, ...island.friends!, island.portal];
        expect(goals.filter((goal) => !canReach(goal)), String(island.name)).toEqual([]);
      }
    });
  });

  it('joins every key, crystal and gate of the labyrinth', async () => {
    const { FLOORS, buildFloor, distances } = await load('crystal-maze-3d/floors.js');
    FLOORS.forEach(({ name, keys }: { name: string; keys: number }, i: number) => {
      const floor = buildFloor(i);
      const steps = distances(floor.isOpen, floor.size, floor.start);
      const goals = [...floor.keys, ...floor.shards, floor.exit];
      expect(floor.keys, name).toHaveLength(keys);
      expect(goals.filter(([x, z]: number[]) => !steps.has(z! * floor.size + x!)), name).toEqual([]);
    });
  });

  it('knows when a paper tower balances', async () => {
    const { BASE, land, makePiece, weakest } = await load('stack-towers-3d/balance.js');
    const base = { ...BASE, restsOn: [], band: null };
    const build = (...pieces: [string, number[], number][]) =>
      pieces.reduce((tower, [shape, at, turn]) => [...tower, land(tower, makePiece(shape, at, turn))], [base]);

    const steady = build(['cube', [0, 0], 0], ['beam', [0, 0], 0]);
    expect(steady[1].y).toBeCloseTo(0.6);
    expect(steady[2].y).toBeCloseTo(1.75);
    expect(weakest(steady).room).toBeGreaterThan(0.4);
    // Too far out, it tips. A weight on the other end holds it again.
    expect(weakest(build(['cube', [0, 0], 0], ['beam', [1.2, 0], 0])).room).toBeLessThan(0);
    const lopsided = build(['cube', [0, 0], 0], ['beam', [0.8, 0], 0]);
    const held = [...lopsided, land(lopsided, makePiece('lantern', [-0.4, 0], 0))];
    expect(weakest(held).room).toBeGreaterThan(weakest(lopsided).room);
    // Wind pushes the top towards the near edge, and a miss is a miss.
    expect(weakest(steady, [0, 0.4]).room).toBeLessThan(weakest(steady).room);
    expect(land(steady, makePiece('cube', [6, 0], 0))).toBeNull();
  });

  it('buries whole skeletons for four dinosaurs', async () => {
    const { DINOSAURS } = await load('dino-fossil-dig-3d/dinosaurs.js');
    expect(DINOSAURS).toHaveLength(4);
    for (const { name, parts } of DINOSAURS) {
      expect(parts.length, name).toBeGreaterThanOrEqual(7);
      for (const part of parts) {
        const { count, low, high } = part.shape().data;
        expect(count, `${name}: ${part.name}`).toBeGreaterThan(30);
        expect([...low, ...high].every(Number.isFinite), `${name}: ${part.name}`).toBe(true);
        expect(part.fact.length).toBeGreaterThan(20);
      }
    }
  });
});
