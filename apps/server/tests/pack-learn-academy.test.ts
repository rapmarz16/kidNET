import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { errorsIn, scanPack } from '@kidnet/pack-builder';
import { describe, expect, it } from 'vitest';
import type { AppContext } from '../src/context.js';
import { ADA, BEN, household, MAC } from './family.js';
import { testApp } from './helpers.js';

const packs = fileURLToPath(new URL('../../minisites/packs', import.meta.url));
const academy = join(packs, 'learn-academy');
const early = ['phonics-meadow', 'counting-bakery', 'pattern-caterpillar', 'clockwork-town'];
const older = [
  'fraction-pizzeria',
  'word-smithy',
  'circuit-workbench',
  'optics-prism-lab',
  'algebra-balance',
  'eco-food-web',
  'logic-gate-forge',
  'cipher-detective',
];

describe('KidNet Learning Academy', () => {
  it('scans offline with twelve independent Learn entries and covers', async () => {
    const { issues, manifest } = await scanPack(academy);
    expect(errorsIn(issues)).toEqual([]);
    expect(issues.filter(({ code }) => code === 'external-url')).toEqual([]);
    expect(manifest?.items.map((item) => item.slug).sort()).toEqual([...early, ...older].sort());
    for (const item of manifest!.items) {
      expect(item).toMatchObject({
        wing: 'learn',
        executionModel: 'client_static',
        offlineVerified: true,
        licenseSpdx: 'MIT',
        entryPath: item.slug + '/index.html',
        thumbnail: item.slug + '/thumb.svg',
      });
    }
  });

  it('registers alongside the original packs and gates each folder, including alternate URLs', async () => {
    let ctx!: AppContext;
    const app = await testApp(
      { KIDNET_DEV_SIM: '1', KIDNET_PACKS_DIR: packs },
      {
        extraRoutes: (_, context) => {
          ctx = context;
        },
      },
    );
    for (const slug of ['create-studios', 'explore-starter', 'play-arcade', 'play-starter']) {
      ctx.registry.registerPack(join(packs, slug));
    }
    const packId = ctx.registry.registerPack(academy);
    expect(ctx.content.packEntries(packId)).toHaveLength(12);
    const family = await household(app, [{ ...ADA, ageTier: 1 }, BEN]);
    const junior = await family.signIn(MAC.ipad, family.ada);
    const senior = await family.signIn(MAC.tablet, family.ben, '5678');

    for (const slug of [...early, ...older]) {
      const item = ctx.content.findBySlug(slug)!;
      expect(item.packId, slug).toBe(packId);
      const base = '/apps/' + slug + '/';
      const kid = early.includes(slug) ? junior : senior;
      for (const file of [item.entryPath, item.thumbnailPath, slug + '/' + slug + '.js']) {
        expect((await kid.get(base + file)).statusCode, base + file).toBe(200);
        if (older.includes(slug)) {
          expect((await junior.get(base + file)).statusCode, slug).toBe(403);
          expect(await junior.outcome('GET', '/apps/phonics-meadow/' + file)).toEqual([403, 'not_in_item']);
        }
      }
      for (const file of ['academy.css', 'craft2d.js', 'audio.js', 'kidnet-learn.js']) {
        const url = new URL('../shared/' + file, 'http://kid.net' + base + item.entryPath);
        expect((await kid.get(url.pathname)).statusCode, url.pathname).toBe(200);
      }
    }
  });
});
