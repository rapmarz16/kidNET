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
const PACK = 'geo-explorer';
const PACK_DIR = join(PACKS_DIR, PACK);
const EXISTING_PACKS = [
  'create-studios',
  'explore-starter',
  'labs-3d-learn',
  'learn-academy',
  'play-arcade',
  'play-deluxe',
  'play-starter',
  'worlds-3d-play',
] as const;

const SLUGS = ['geoscout-3d', 'world-landmarks-3d'] as const;

const PIP: CreateProfile = { name: 'Pip', avatarKey: 'fox', ageTier: 1, pin: PIN };
const ADA: CreateProfile = { name: 'Ada', avatarKey: 'owl', ageTier: 2, pin: PIN };

const read = (path: string) => readFileSync(join(PACK_DIR, path), 'utf8');
const manifest = () => JSON.parse(read('manifest.json')) as KidpackManifest;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const load = (path: string): Promise<any> => import(pathToFileURL(join(PACK_DIR, path)).href);

async function setupGeoHome() {
  let ctx!: AppContext;
  const app = await testApp(
    { KIDNET_DEV_SIM: '1', KIDNET_PACKS_DIR: PACKS_DIR },
    {
      extraRoutes: (_instance, context) => {
        ctx = context;
      },
    },
  );
  const { ada: pip, ben: ada, signIn } = await household(app, [PIP, ADA]);
  return { ctx, pip: await signIn(MAC.ipad, pip), ada: await signIn(MAC.tablet, ada) };
}

describe('the geo-explorer pack', () => {
  it('passes scanPack with 0 errors and 0 external URLs', async () => {
    const { manifest: scanned, issues } = await scanPack(PACK_DIR);
    expect(errorsIn(issues)).toEqual([]);
    expect(issues.filter(({ code }) => code === 'external-url')).toEqual([]);
    expect(issues).toEqual([]);
    expect(scanned?.pack).toMatchObject({
      slug: PACK,
      title: 'GeoScout & World Landmarks',
      version: '1.0.0',
      license: 'MIT License',
      attribution: 'KidNet-Pi Originals',
    });
    expect(scanned?.items.map(({ slug }) => slug).sort()).toEqual([...SLUGS]);
  });

  it('describes both activities accurately and avoids all slug collisions including world-atlas-pro', () => {
    const data = manifest();
    expect(data.items).toHaveLength(2);
    const bySlug = Object.fromEntries(data.items.map((item) => [item.slug, item]));
    expect(bySlug['geoscout-3d']).toMatchObject({
      wing: 'play',
      type: 'game_html5',
      genre: 'geography',
      executionModel: 'client_static',
      inputModes: ['touch', 'mouse', 'keyboard'],
      minAge: 7,
      maxAge: 18,
      ageTiers: [2, 3, 4],
      accessLevelDefault: 'guided',
      entryPath: 'geoscout-3d/index.html',
      thumbnail: 'geoscout-3d/thumb.svg',
      offlineVerified: true,
      licenseSpdx: 'MIT',
    });
    expect(bySlug['world-landmarks-3d']).toMatchObject({
      wing: 'explore',
      type: 'atlas',
      genre: 'geography',
      executionModel: 'client_static',
      inputModes: ['touch', 'mouse', 'keyboard'],
      minAge: 5,
      maxAge: 18,
      ageTiers: [1, 2, 3, 4],
      accessLevelDefault: 'guided',
      entryPath: 'world-landmarks-3d/index.html',
      thumbnail: 'world-landmarks-3d/thumb.svg',
      offlineVerified: true,
      licenseSpdx: 'MIT',
    });

    const otherSlugs = new Set<string>(['world-atlas-pro']);
    for (const packSlug of EXISTING_PACKS) {
      const other = JSON.parse(readFileSync(join(PACKS_DIR, packSlug, 'manifest.json'), 'utf8')) as KidpackManifest;
      otherSlugs.add(other.pack.slug);
      for (const item of other.items) otherSlugs.add(item.slug);
    }
    expect(otherSlugs.has(data.pack.slug)).toBe(false);
    for (const item of data.items) {
      expect(otherSlugs.has(item.slug), item.slug).toBe(false);
    }
  });

  it('has rich custom vector thumbnails <= 150 KB with no unsafe SVG tags and no inline scripts', () => {
    const covers = SLUGS.map((slug) => read(`${slug}/thumb.svg`));
    expect(new Set(covers).size).toBe(SLUGS.length);
    for (const [i, cover] of covers.entries()) {
      expect(Buffer.byteLength(cover), SLUGS[i]).toBeLessThanOrEqual(150 * 1024);
      expect(cover.match(/<(?:linear|radial)Gradient\b/g)?.length, SLUGS[i]).toBeGreaterThanOrEqual(5);
      expect(cover.match(/<(?:path|circle|ellipse|rect)\b/g)?.length, SLUGS[i]).toBeGreaterThanOrEqual(25);
      expect(cover).not.toMatch(/<script|<image|<foreignObject|\son\w+=/i);
    }
    for (const slug of SLUGS) {
      const html = read(`${slug}/index.html`);
      expect(html, slug).not.toMatch(/<script(?![^>]*\bsrc=)/i);
      expect(html, slug).not.toMatch(/https?:\/\//i);
    }
  });

  it('has all 21 shared files intact and only imports existing local modules', () => {
    const shared = readdirSync(join(PACK_DIR, 'shared')).sort();
    expect(shared).toHaveLength(21);
    const files = readdirSync(PACK_DIR, { recursive: true, encoding: 'utf8' }).map((f) => f.replaceAll('\\', '/'));
    for (const file of files.filter((f) => f.endsWith('.js'))) {
      for (const [, target] of read(file).matchAll(/^(?:import|export)\s(?:[^;'"]*\sfrom\s)?'([^']+)';$/gm)) {
        const resolved = new URL(target!, `file:///${file}`).pathname.slice(1);
        expect(target, file).toMatch(/^\.\.?\//);
        expect(files, `${file} imports ${target}`).toContain(resolved);
      }
    }
  });
});

describe('geo-explorer data & math invariants', () => {
  it('matches all 36 LOCATIONS 1:1 with SCENES and validates every field', async () => {
    const { LOCATIONS, CONTINENTS, BIOMES, CLIMATES } = await load('shared/locations.js');
    const { SCENES } = await load('shared/scenes.js');

    expect(LOCATIONS).toHaveLength(36);
    const ids = LOCATIONS.map((place: { id: string }) => place.id);
    expect(new Set(ids).size).toBe(36);
    expect(Object.keys(SCENES).sort()).toEqual([...ids].sort());

    const continents = new Set<string>();
    for (const place of LOCATIONS) {
      expect(place.lat, place.id).toBeGreaterThanOrEqual(-90);
      expect(place.lat, place.id).toBeLessThanOrEqual(90);
      expect(place.lon, place.id).toBeGreaterThanOrEqual(-180);
      expect(place.lon, place.id).toBeLessThanOrEqual(180);
      expect(CONTINENTS, place.id).toContain(place.continent);
      expect(BIOMES, place.id).toHaveProperty(place.biome);
      expect(CLIMATES, place.id).toHaveProperty(place.climateZone);
      expect(place.clues, place.id).toHaveLength(3);
      for (const clue of place.clues) expect(clue.trim().length, place.id).toBeGreaterThan(10);
      expect(place.hotspots.length, place.id).toBeGreaterThanOrEqual(3);
      for (const spot of place.hotspots) {
        expect(typeof spot.yaw, place.id).toBe('number');
        expect(typeof spot.pitch, place.id).toBe('number');
        expect(spot.title.trim().length, place.id).toBeGreaterThan(0);
        expect(spot.text.trim().length, place.id).toBeGreaterThan(10);
      }
      expect(place.kiwixQuery.trim().length, place.id).toBeGreaterThan(0);
      expect(place.fieldNotes.trim().length, place.id).toBeGreaterThan(20);
      continents.add(place.continent);
    }
    expect(continents).toEqual(new Set(CONTINENTS));
  });

  it('opens every scene level enough to see the horizon, with every hotspot in reach of the view', async () => {
    const { LOCATIONS } = await load('shared/locations.js');
    const { projectDirection } = await load('shared/pano3d.js');
    for (const place of LOCATIONS) {
      const tilt = place.tilt ?? 2;
      expect(Math.abs(tilt), place.id).toBeLessThanOrEqual(20);
      expect(place.heading, place.id).toBeGreaterThanOrEqual(0);
      expect(place.heading, place.id).toBeLessThan(360);
      for (const spot of place.hotspots) {
        expect(Math.abs(spot.pitch), `${place.id}: ${spot.title}`).toBeLessThan(80);
        const straight = projectDirection(spot.yaw, spot.pitch, { yaw: spot.yaw, pitch: spot.pitch, fov: 85 }, 1280, 740);
        expect(straight.x).toBeCloseTo(640, 6);
        expect(straight.y).toBeCloseTo(370, 6);
        // The same bearing written past the south edge of the picture lands on the same pixel.
        const wrapped = projectDirection(spot.yaw + 360, spot.pitch, { yaw: spot.yaw - 10, pitch: 0, fov: 85 }, 1280, 740);
        const plain = projectDirection(spot.yaw, spot.pitch, { yaw: spot.yaw - 10, pitch: 0, fov: 85 }, 1280, 740);
        expect(wrapped.x).toBeCloseTo(plain.x, 6);
      }
    }
  });

  it('has no seams: noise joins up at north, and no coastline runs across the whole map', async () => {
    const { ringNoise } = await load('shared/paint-kit.js');
    for (const detail of [0.05, 0.4, 2]) {
      expect(ringNoise(0, detail, 3)).toBeCloseTo(ringNoise(360, detail, 3), 9);
      expect(Math.abs(ringNoise(359.99, detail, 3) - ringNoise(0.01, detail, 3))).toBeLessThan(0.05);
    }
    const { COASTLINES } = await load('shared/coastlines.js');
    expect(COASTLINES.length).toBeGreaterThan(700);
    for (const [index, ring] of COASTLINES.entries()) {
      for (let i = 0; i < ring.length; i += 2) {
        const [lon, lat] = [ring[i], ring[i + 1]];
        const [nextLon, nextLat] = [ring[(i + 2) % ring.length], ring[(i + 3) % ring.length]];
        // Only Antarctica goes all the way round, and its long side lies at the pole.
        if (Math.abs(nextLon - lon) > 60) expect(Math.min(lat, nextLat), `ring ${index}`).toBe(-90);
      }
    }
  });

  it('computes accurate Haversine distances, scoring, hint multipliers and deterministic seeds', async () => {
    const {
      haversineKm,
      kmToMiles,
      distanceText,
      scoreFor,
      afterHints,
      HINT_SHARES,
      MAX_POINTS,
      PERFECT_KM,
      seeded,
    } = await load('shared/geo-math.js');

    expect(haversineKm({ lat: 0, lon: 0 }, { lat: 0, lon: 0 })).toBe(0);
    // Antimeridian crossing: 2 degrees along equator ≈ 222.39 km.
    expect(haversineKm({ lat: 0, lon: 179 }, { lat: 0, lon: -179 })).toBeCloseTo(222.39, 1);
    // London to New York ≈ 5,570 km.
    const lonNyc = haversineKm({ lat: 51.5074, lon: -0.1278 }, { lat: 40.7128, lon: -74.006 });
    expect(lonNyc).toBeGreaterThan(5500);
    expect(lonNyc).toBeLessThan(5650);
    expect(kmToMiles(16.09344)).toBeCloseTo(10, 4);
    expect(distanceText(1234.6, 'km')).toBe('1,235 km');
    expect(distanceText(160.9344, 'mi')).toBe('100 mi');

    // Scoring: <= PERFECT_KM gives MAX_POINTS; decays monotonically with distance.
    expect(scoreFor(0)).toBe(MAX_POINTS);
    expect(scoreFor(PERFECT_KM)).toBe(MAX_POINTS);
    expect(scoreFor(500)).toBeGreaterThan(scoreFor(2000));
    expect(scoreFor(2000)).toBeGreaterThan(scoreFor(10000));
    expect(scoreFor(-5)).toBe(0);
    // Continent scope decays faster than world scope.
    expect(scoreFor(500, 'Europe')).toBeLessThan(scoreFor(500));

    // Hint shares: [1, 0.9, 0.75, 0.55].
    expect(HINT_SHARES).toEqual([1, 0.9, 0.75, 0.55]);
    expect(afterHints(4000, 0)).toBe(4000);
    expect(afterHints(4000, 1)).toBe(3600);
    expect(afterHints(4000, 2)).toBe(3000);
    expect(afterHints(4000, 3)).toBe(2200);

    // Deterministic daily seed.
    const a = seeded('geoscout-daily:2026-12-28');
    const b = seeded('geoscout-daily:2026-12-28');
    expect([a(), a(), a()]).toEqual([b(), b(), b()]);
  });
});

describe('geo-explorer policy & serving enforcement', () => {
  it('registers beside all 8 existing packs with 0 collisions and gates Tier-1 vs Tier-2+', async () => {
    const { ctx, pip, ada } = await setupGeoHome();
    expect(ctx.registry.loadAll().skipped).toEqual([]);

    const rows = ctx.db
      .prepare('SELECT i.slug, p.slug AS pack FROM content_items i JOIN content_packs p ON p.id = i.pack_id')
      .all() as Array<{ slug: string; pack: string }>;
    expect(new Set(rows.map(({ slug }) => slug)).size).toBe(rows.length);
    expect(rows.filter(({ pack }) => pack === PACK).map(({ slug }) => slug).sort()).toEqual([...SLUGS]);

    // Tier-1 child (Pip): 403 on geoscout-3d, 200 on world-landmarks-3d (and shared files via world-landmarks-3d).
    expect((await pip.get('/apps/geoscout-3d/geoscout-3d/index.html')).statusCode).toBe(403);
    expect((await pip.get('/apps/geoscout-3d/geoscout-3d/geoscout-3d.js')).statusCode).toBe(403);
    expect((await pip.get('/apps/world-landmarks-3d/geoscout-3d/index.html')).statusCode).toBe(403);
    expect((await pip.get('/apps/world-landmarks-3d/world-landmarks-3d/index.html')).statusCode).toBe(200);
    expect((await pip.get('/apps/world-landmarks-3d/world-landmarks-3d/thumb.svg')).statusCode).toBe(200);
    expect((await pip.get('/apps/world-landmarks-3d/shared/pano3d.js')).statusCode).toBe(200);

    // Tier-2 child (Ada): 200 on both activities and shared files.
    for (const slug of SLUGS) {
      expect((await ada.get(`/apps/${slug}/${slug}/index.html`)).statusCode, slug).toBe(200);
      expect((await ada.get(`/apps/${slug}/${slug}/${slug}.js`)).statusCode, slug).toBe(200);
      expect((await ada.get(`/apps/${slug}/${slug}/${slug}.css`)).statusCode, slug).toBe(200);
      expect((await ada.get(`/apps/${slug}/${slug}/thumb.svg`)).statusCode, slug).toBe(200);
      expect((await ada.get(`/apps/${slug}/shared/geo.css`)).statusCode, slug).toBe(200);
    }

    // Score submission works for Tier-2+ on geoscout-3d and respects Cozy Mode.
    const submitted = await ada.post('/api/arcade/scores/geoscout-3d', {
      score: 18450,
      meta: { mode: 'classic', rounds: 5 },
    });
    expect(submitted.statusCode).toBe(200);
    expect(submitted.json()).toMatchObject({
      slug: 'geoscout-3d',
      cozyMode: false,
      personalBest: { score: 18450 },
    });
    expect(submitted.json().scores).toHaveLength(1);

    await ada.request('PUT', '/api/arcade/cozy-mode', { enabled: true });
    const cozyBoard = await ada.get('/api/arcade/scores/geoscout-3d');
    expect(cozyBoard.statusCode).toBe(200);
    expect(cozyBoard.json()).toMatchObject({
      cozyMode: true,
      scores: [],
      personalBest: { score: 18450 },
    });
  });
});
