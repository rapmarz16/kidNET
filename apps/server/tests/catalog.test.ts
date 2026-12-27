import { join } from 'node:path';
import BetterSqlite3 from 'better-sqlite3';
import {
  catalogItemSchema, catalogResponseSchema, creditsResponseSchema,
  type CatalogItem, type CatalogResponse, type CreditsResponse,
} from '@kidnet/shared';
import { describe, expect, it } from 'vitest';
import { ContentRegistry } from '../src/content/registry.js';
import { Browser, MAC, PIN, household } from './family.js';
import { onCleanup, tempDir, testApp } from './helpers.js';
import { manifestItem, writePack, zimItem } from './packs.js';
import { services } from './services.js';

const ITEMS = [
  manifestItem('counting', { title: 'Counting Café', tags: ['numbers'] }),
  manifestItem('typing', { title: 'Typing Tower', genre: 'typing', inputModes: ['keyboard'], type: 'game_html5' }),
  manifestItem('maze', { title: 'Block Maze', genre: 'coding', wing: 'play', type: 'blockly_game', accessLevelDefault: 'standard' }),
  manifestItem('teen', { title: 'Teen Lab', genre: 'chemistry', minAge: 13, ageTiers: [4], accessLevelDefault: 'expanded' }),
  manifestItem('snap', { title: 'Snap Blocks', licenseSpdx: 'AGPL-3.0', license: 'GNU AGPL v3', sourceUrl: 'https://example.org/snap' }),
  zimItem('wiki', 'wiki_en', { title: 'Wiki', licenseSpdx: 'CC-BY-SA-4.0', license: 'CC BY-SA 4.0' }),
];

/** Ada (tier 2) and a caregiver, with the items above installed. */
async function library(env: NodeJS.ProcessEnv = {}) {
  const dir = tempDir();
  const packsDir = join(dir, 'packs');
  writePack(packsDir, 'learn-pack', ITEMS);
  const dbPath = join(dir, 'kidnet.db');
  const settings = { KIDNET_DEV_SIM: '1', KIDNET_DB_PATH: dbPath, KIDNET_PACKS_DIR: packsDir, ...env };
  const app = await testApp(settings);
  const home = await household(app);
  const child = await home.signIn(MAC.ipad, home.ada);
  const all = (await home.parent.get('/api/admin/content')).json();
  const ids = Object.fromEntries(all.items.map((item: CatalogItem) => [item.slug, item.id])) as Record<string, string>;
  const slugs = async (query = '') => {
    const response = await child.get(`/api/catalog${query}`);
    expect(response.statusCode, response.body).toBe(200);
    return (response.json() as CatalogResponse).items.map((item) => item.slug);
  };
  const override = (contentId: string, decision: 'allow' | 'block') =>
    home.parent.request('PUT', '/api/admin/overrides', { profileId: home.ada, contentId, decision });
  return { ...home, child, ids, slugs, override, packsDir, dbPath, settings };
}

describe('GET /api/catalog', () => {
  it('needs a signed-in child', async () => {
    const { browser, parent } = await library();
    for (const url of ['/api/catalog', '/api/catalog/surprise', '/api/favorites', '/api/stories/x']) {
      expect(await browser(MAC.visitor).outcome('GET', url)).toEqual([401, 'unauthenticated']);
      expect(await parent.outcome('GET', url)).toEqual([403, 'child_required']);
    }
  });

  it('lists permitted items in the shared format', async () => {
    const { child } = await library();
    const catalog = catalogResponseSchema.parse((await child.get('/api/catalog')).json());
    expect(catalog.items.map((item) => item.title)).toEqual([
      'Block Maze', 'Counting Café', 'Snap Blocks', 'Typing Tower', 'Wiki',
    ]);
    expect(catalog.total).toBe(5);
    expect(catalog.availableGenres).toEqual(['coding', 'math', 'typing']);
    expect(catalog.availableRuntimes).toEqual(['blockly_game', 'game_html5', 'html5_app', 'zim_archive']);
  });

  it('applies every filter', async () => {
    const { slugs, child, ids } = await library();
    await child.post(`/api/favorites/${ids.maze}`);
    expect(await slugs('?wing=play')).toEqual(['maze']);
    expect(await slugs('?genre=typing')).toEqual(['typing']);
    expect(await slugs('?runtime=zim_archive')).toEqual(['wiki']);
    expect(await slugs('?touchOnly=true')).not.toContain('typing');
    expect(await slugs('?touchOnly=false')).toContain('typing');
    expect(await slugs('?favorites=1')).toEqual(['maze']);
    expect(await slugs('?q=cafe')).toEqual(['counting']);
    expect(await slugs('?q=NUMBERS%20counting')).toEqual(['counting']);
    expect(await slugs('?wing=learn&genre=math&q=teen')).toEqual([]);
    expect(await child.outcome('GET', '/api/catalog?wing=attic')).toEqual([400, 'bad_request']);
  });

  it('keeps the other filter chips available within a wing', async () => {
    const { child } = await library();
    const catalog = (await child.get('/api/catalog?wing=learn&genre=typing')).json();
    expect(catalog.availableGenres).toEqual(['math', 'typing']);
  });

  it('follows overrides, wings and global switches', async () => {
    const { slugs, override, ids, parent, ada } = await library();
    await override(ids.teen!, 'allow');
    await override(ids.counting!, 'block');
    await parent.request('PATCH', `/api/admin/content/${ids.typing}`, { isEnabledGlobal: false });
    await parent.request('PUT', `/api/admin/profiles/${ada}`, { enabledWings: ['learn'] });
    expect(await slugs()).toEqual(['snap', 'teen', 'wiki']);
  });
});

describe('GET /api/catalog/surprise', () => {
  it('only ever picks permitted items', async () => {
    const { child, override, ids } = await library();
    for (const slug of ['counting', 'typing', 'maze', 'snap']) await override(ids[slug]!, 'block');
    for (let i = 0; i < 10; i++) {
      expect(catalogItemSchema.parse((await child.get('/api/catalog/surprise')).json()).slug).toBe('wiki');
    }
    await override(ids.wiki!, 'block');
    expect(await child.outcome('GET', '/api/catalog/surprise')).toEqual([404, 'nothing_available']);
  });
});

describe('/api/favorites', () => {
  it('stars and unstars permitted items', async () => {
    const { child, ids } = await library();
    expect((await child.post(`/api/favorites/${ids.maze}`)).json()).toEqual({ favoriteIds: [ids.maze] });
    await child.post(`/api/favorites/${ids.maze}`);
    const both = (await child.post(`/api/favorites/${ids.wiki}`)).json().favoriteIds;
    expect(new Set(both)).toEqual(new Set([ids.maze, ids.wiki]));
    expect((await child.request('DELETE', `/api/favorites/${ids.maze}`)).json()).toEqual({ favoriteIds: [ids.wiki] });
    expect((await child.get('/api/favorites')).json()).toEqual({ favoriteIds: [ids.wiki] });
  });

  it('refuses restricted and unknown items, and hides ones blocked later', async () => {
    const { child, ids, override } = await library();
    expect(await child.outcome('POST', `/api/favorites/${ids.teen}`)).toEqual([403, 'age_gated']);
    expect(await child.outcome('POST', '/api/favorites/nothing')).toEqual([404, 'content_not_found']);
    await child.post(`/api/favorites/${ids.maze}`);
    await override(ids.maze!, 'block');
    expect((await child.get('/api/favorites')).json()).toEqual({ favoriteIds: [] });
  });

  it('keeps each child separate', async () => {
    const { child, ids, signIn, ben } = await library();
    await child.post(`/api/favorites/${ids.maze}`);
    const other = await signIn(MAC.tablet, ben, '5678');
    expect((await other.get('/api/favorites')).json()).toEqual({ favoriteIds: [] });
  });
});

describe('GET /api/credits', () => {
  it('is public and carries the license notices', async () => {
    const { browser } = await library();
    const { entries } = creditsResponseSchema.parse((await browser(MAC.visitor).get('/api/credits')).json());
    expect(entries[0]).toMatchObject({
      kind: 'pack', slug: 'learn-pack', wing: null, licenseSpdx: 'AGPL-3.0 AND CC-BY-SA-4.0 AND MIT',
    });
    const of = (slug: string) => entries.find((entry) => entry.slug === slug)!;
    expect(of('snap')).toMatchObject({ licenseSpdx: 'AGPL-3.0', sourceUrl: 'https://example.org/snap' });
    expect(of('snap').attribution).toMatch(/^snap authors — .*source code is available from https:\/\/example\.org\/snap/);
    expect(of('wiki').attribution).toContain('Shared under CC-BY-SA-4.0');
    expect(of('counting').attribution).toBe('counting authors');
  });

  it('leaves out what is switched off', async () => {
    const { parent, ids, browser } = await library();
    await parent.request('PATCH', `/api/admin/content/${ids.snap}`, { isEnabledGlobal: false });
    const { entries } = (await browser(MAC.visitor).get('/api/credits')).json() as CreditsResponse;
    expect(entries.map((entry) => entry.slug)).not.toContain('snap');
    expect(entries[0]!.licenseSpdx).toBe('CC-BY-SA-4.0 AND MIT');
  });
});

describe('/api/admin/content', () => {
  it('is for caregivers only', async () => {
    const { child, ids, browser } = await library();
    for (const [method, url] of [
      ['GET', '/api/admin/content'],
      ['PATCH', '/api/admin/content/bulk'],
      ['PATCH', `/api/admin/content/${ids.maze}`],
    ] as const) {
      expect(await child.outcome(method, url)).toEqual([403, 'caregiver_required']);
      expect(await browser(MAC.visitor).outcome(method, url)).toEqual([401, 'unauthenticated']);
    }
  });

  it('lists packs, items and overrides, with filters', async () => {
    const { parent, ids, override, ada } = await library();
    await override(ids.teen!, 'allow');
    const list = async (query = '') => (await parent.get(`/api/admin/content${query}`)).json();
    const all = await list();
    expect(all).toMatchObject({ total: 6, packs: [{ slug: 'learn-pack', itemCount: 6, isEnabled: true }] });
    expect(all.packs[0].sizeBytes).toBeGreaterThan(0);
    expect(all.items.find((item: CatalogItem) => item.slug === 'teen')).toMatchObject({
      isEnabledGlobal: true,
      packSlug: 'learn-pack',
      overrides: [{ profileId: ada, decision: 'allow', note: null }],
    });
    const slugs = async (query: string) => (await list(query)).items.map((item: CatalogItem) => item.slug);
    expect(await slugs('?wing=play')).toEqual(['maze']);
    expect(await slugs('?genre=chemistry')).toEqual(['teen']);
    expect(await slugs('?runtime=zim_archive')).toEqual(['wiki']);
    expect(await slugs('?licenseSpdx=AGPL-3.0')).toEqual(['snap']);
    expect(await slugs('?q=tower')).toEqual(['typing']);
    expect(await slugs(`?packId=${all.packs[0].id}`)).toHaveLength(6);
    expect(await slugs('?packId=other')).toEqual([]);
  });

  it('updates one item and records it', async () => {
    const { parent, ids, slugs } = await library();
    const changes = { genre: null, inputModes: ['touch'], minAge: 13, maxAge: 18, ageTiers: [4], accessLevelDefault: 'expanded' };
    const response = await parent.request('PATCH', `/api/admin/content/${ids.maze}`, { ...changes, itemIds: [ids.wiki] });
    expect(response.json()).toMatchObject({ slug: 'maze', ...changes });
    expect(await slugs()).toEqual(['counting', 'snap', 'typing', 'wiki']);
    const [entry] = (await parent.get('/api/admin/audit?limit=1')).json().entries;
    expect(entry).toMatchObject({ action: 'content_updated', actorRole: 'caregiver', targetId: ids.maze, detail: changes });

    expect(await parent.outcome('PATCH', '/api/admin/content/none', { minAge: 5 })).toEqual([404, 'content_not_found']);
    expect(await parent.outcome('PATCH', `/api/admin/content/${ids.maze}`, {})).toEqual([400, 'bad_request']);
    expect(await parent.outcome('PATCH', `/api/admin/content/${ids.teen}`, { maxAge: 9 })).toEqual([400, 'bad_request']);
  });

  it('updates many items together or not at all', async () => {
    const { parent, ids, slugs } = await library();
    const bulk = (itemIds: string[], changes: object) =>
      parent.request('PATCH', '/api/admin/content/bulk', { itemIds, ...changes });
    const entries = async () => (await parent.get('/api/admin/audit')).json().entries;

    const done = await bulk([ids.maze!, ids.counting!], { isEnabledGlobal: false, genre: 'quiet' });
    expect(done.json()).toMatchObject({ updated: 2, items: [{ genre: 'quiet' }, { genre: 'quiet' }] });
    expect(await slugs()).toEqual(['snap', 'typing', 'wiki']);
    const after = await entries();
    expect(after[0]).toMatchObject({
      action: 'content_bulk_updated', detail: { itemIds: [ids.maze, ids.counting], changes: { genre: 'quiet' } },
    });

    // The second item cannot take the change, so the first must not keep it.
    expect((await bulk([ids.snap!, 'missing'], { isEnabledGlobal: false })).statusCode).toBe(404);
    expect((await bulk([ids.snap!, ids.teen!], { maxAge: 9 })).statusCode).toBe(400);
    expect(await slugs()).toEqual(['snap', 'typing', 'wiki']);
    expect(await entries()).toHaveLength(after.length);

    expect((await bulk(Array.from({ length: 501 }, (_, i) => `id-${i}`), { minAge: 5 })).statusCode).toBe(400);
  });
});

describe('pack registry', () => {
  it('keeps ids, favorites, overrides and curation across restarts and updates', async () => {
    const first = await library();
    const { ids, parent, child, packsDir } = first;
    await child.post(`/api/favorites/${ids.counting}`);
    await parent.request('PATCH', '/api/admin/content/bulk', { itemIds: [ids.counting], genre: 'picked', minAge: 6 });
    const before = (await parent.get('/api/admin/content')).json();
    await first.app.close();

    const again = await testApp(first.settings);
    const parentAgain = new Browser(again, MAC.parent);
    parentAgain.cookie = parent.cookie;
    // The simulated clock starts again at the real time, so sign in afresh.
    await parentAgain.post('/api/auth/parent/login', { passcode: 'let-me-in' });
    expect((await parentAgain.get('/api/admin/content')).json()).toEqual(before);
    await again.close();

    writePack(packsDir, 'learn-pack', [
      manifestItem('counting', { title: 'Counting Two', genre: 'other', minAge: 2, maxAge: 5 }),
      manifestItem('brand-new'),
    ]);
    const updated = await testApp(first.settings);
    const later = new Browser(updated, MAC.parent);
    await later.post('/api/auth/parent/login', { passcode: 'let-me-in' });
    const { items } = (await later.get('/api/admin/content')).json();
    expect(items.map((item: CatalogItem) => item.slug)).toEqual(['brand-new', 'counting']);
    expect(items[1]).toMatchObject({ id: ids.counting, title: 'Counting Two', genre: 'picked', minAge: 6, maxAge: 18 });
    const kid = new Browser(updated, MAC.ipad);
    await kid.post('/api/auth/kid/login', { profileId: first.ada, pin: PIN });
    expect((await kid.get('/api/favorites')).json()).toEqual({ favoriteIds: [ids.counting] });
  });

  it('skips broken packs and loads the rest', () => {
    const { db, clock } = services('2026-07-15T12:00:00.000Z');
    const packsDir = join(tempDir(), 'packs');
    const registry = new ContentRegistry(db, clock, packsDir);
    expect(registry.loadAll()).toEqual({ loaded: [], skipped: [] });

    writePack(packsDir, 'a-good', [manifestItem('one')]);
    writePack(packsDir, 'b-clash', [manifestItem('fresh'), manifestItem('one')]);
    writePack(packsDir, 'c-license', [manifestItem('two', { licenseSpdx: 'Proprietary' as 'MIT' })]);
    writePack(packsDir, 'd-json', [], { 'manifest.json': '{' });
    writePack(packsDir, '.partial-x', [manifestItem('three')]);
    writePack(packsDir, 'e-renamed', [manifestItem('four')], {
      'manifest.json': JSON.stringify({
        schemaVersion: 1,
        pack: { slug: 'other', title: 'x', version: '1.0.0', license: 'MIT', attribution: 'x' },
        items: [manifestItem('four')],
      }),
    });
    const report = registry.loadAll();
    expect(report.loaded).toEqual(['a-good']);
    expect(report.skipped.map((entry) => entry.folder)).toEqual(['b-clash', 'c-license', 'd-json', 'e-renamed']);
    expect(db.prepare('SELECT slug FROM content_items').pluck().all()).toEqual(['one']);
    expect(db.prepare('SELECT slug FROM content_packs').pluck().all()).toEqual(['a-good']);
  });

  it('does not add tables', async () => {
    const { dbPath } = await library();
    const db = new BetterSqlite3(dbPath, { readonly: true });
    onCleanup(() => db.close());
    const tables = db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'").all();
    expect(tables).toHaveLength(16); // The 15 of docs/03 §7, and schema_migrations.
  });
});
