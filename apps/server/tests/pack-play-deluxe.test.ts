import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { errorsIn, scanPack } from '@kidnet/pack-builder';
import { describe, expect, it } from 'vitest';
import type { AppContext } from '../src/context.js';
import { ADA, BEN, MAC, household } from './family.js';
import { testApp } from './helpers.js';

const packs = fileURLToPath(new URL('../../minisites/packs', import.meta.url));
const restricted = [
  'code-rover-mars',
  'lunar-lander-pro',
  'orbit-slingshot',
  'nonogram-gallery',
  'sky-balloon-voyage',
  'hex-territory',
  'chess-tactics-club',
  'rhythm-fireflies',
];
const shared = ['game2d.js', 'kidnet-play.js', 'audio.js', 'deluxe.css'];

describe('Deluxe Arcade & Brain Games', () => {
  it('passes the offline scan and has twelve original illustrated entries', async () => {
    const { issues, manifest, files } = await scanPack(join(packs, 'play-deluxe'));
    expect(errorsIn(issues)).toEqual([]);
    expect(issues.filter((issue) => issue.code === 'external-url')).toEqual([]);
    expect(manifest!.items).toHaveLength(12);
    for (const item of manifest!.items) {
      expect(item).toMatchObject({
        type: 'game_html5',
        executionModel: 'client_static',
        licenseSpdx: 'MIT',
        offlineVerified: true,
        entryPath: item.slug + '/index.html',
        thumbnail: item.slug + '/thumb.svg',
      });
      expect(files.find((file) => file.path === item.thumbnail)?.size).toBeLessThanOrEqual(150000);
      expect(item.title.length).toBeLessThanOrEqual(48);
    }
  });
  it('coexists with the starter packs and enforces item boundaries on direct and sibling paths', async () => {
    let ctx!: AppContext;
    const app = await testApp(
      { KIDNET_DEV_SIM: '1', KIDNET_PACKS_DIR: packs },
      {
        extraRoutes: (_, context) => {
          ctx = context;
        },
      },
    );
    const family = await household(app, [
      { ...ADA, ageTier: 1, accessLevel: 'guided' },
      { ...BEN, accessLevel: 'standard' },
    ]);
    const small = await family.signIn(MAC.ipad, family.ada);
    const older = await family.signIn(MAC.tablet, family.ben, '5678');
    for (const slug of ['create-studios', 'explore-starter', 'play-arcade', 'play-starter', 'play-deluxe'])
      ctx.registry.registerPack(join(packs, slug));
    const items = ctx.content.items().filter((item) => item.packSlug === 'play-deluxe');
    expect(items).toHaveLength(12);
    expect(items.map((item) => item.slug)).toEqual(expect.arrayContaining(restricted));
    for (const item of items) {
      const slug = item.slug;
      const gated = restricted.includes(slug);
      const child = gated ? older : small;
      const root = '/apps/' + slug + '/';
      const own = [item.entryPath!, item.thumbnailPath!, slug + '/' + slug + '.js', slug + '/scene.svg'];
      for (const path of [...own, ...shared.map((file) => 'shared/' + file)]) {
        expect((await child.get(root + path)).statusCode, root + path).toBe(200);
      }
      if (gated) {
        for (const path of own) {
          expect((await small.get(root + path)).statusCode, root + path).toBe(403);
          expect((await small.get('/apps/meadow-music-pond/' + path)).statusCode, path).toBe(403);
        }
      }
    }
    const scores = '/api/arcade/scores/water-pipes-garden';
    await older.post(scores, { score: 300 });
    await small.request('PUT', '/api/arcade/cozy-mode', { enabled: true });
    expect((await small.post(scores, { score: 50 })).json()).toMatchObject({
      cozyMode: true,
      personalBest: { score: 50 },
      scores: [],
    });
  }, 15000);
});
