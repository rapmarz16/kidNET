import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { errorsIn, scanPack } from '@kidnet/pack-builder';
import { describe, expect, it } from 'vitest';
import type { AppContext } from '../src/context.js';
import { ADA, BEN, MAC, household } from './family.js';
import { testApp } from './helpers.js';

const packs = fileURLToPath(new URL('../../minisites/packs', import.meta.url));
const shared = ['audio.js', 'kidnet-play.js', 'favorites.css'];
const restricted = ['daily-word-nook'];

describe('Popular Arcade & Cozy Favorites (play-favorites)', () => {
  it('passes the offline scan and has six original illustrated entries', async () => {
    const { issues, manifest, files } = await scanPack(join(packs, 'play-favorites'));
    expect(errorsIn(issues)).toEqual([]);
    expect(issues.filter((issue) => issue.code === 'external-url')).toEqual([]);
    expect(manifest!.items).toHaveLength(6);
    for (const item of manifest!.items) {
      expect(item).toMatchObject({
        wing: 'play',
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

  it('registers cleanly, serves all game assets, enforces age/access boundaries, and records scores', async () => {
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

    for (const slug of ['play-starter', 'play-deluxe', 'play-favorites']) {
      ctx.registry.registerPack(join(packs, slug));
    }

    const items = ctx.content.items().filter((item) => item.packSlug === 'play-favorites');
    expect(items).toHaveLength(6);

    for (const item of items) {
      const slug = item.slug;
      const gated = restricted.includes(slug);
      const child = gated ? older : small;
      const root = '/apps/' + slug + '/';
      const own = [item.entryPath!, item.thumbnailPath!, `${slug}/${slug}.js`];
      for (const path of [...own, ...shared.map((file) => 'shared/' + file)]) {
        expect((await child.get(root + path)).statusCode, root + path).toBe(200);
      }
      if (gated) {
        for (const path of own) {
          expect((await small.get(root + path)).statusCode, root + path).toBe(403);
          expect((await small.get('/apps/orchard-drop-merge/' + path)).statusCode, path).toBe(403);
        }
      }
    }

    const scores = '/api/arcade/scores/orchard-drop-merge';
    await older.post(scores, { score: 820 });
    await small.request('PUT', '/api/arcade/cozy-mode', { enabled: true });
    expect((await small.post(scores, { score: 140 })).json()).toMatchObject({
      cozyMode: true,
      personalBest: { score: 140 },
      scores: [],
    });
  }, 15000);
});
