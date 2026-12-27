import type { CatalogItem } from '@kidnet/shared';
import { describe, expect, it } from 'vitest';
import { overrideKey, readAdminContent } from '../src/lib/admin-content.js';
import {
  addRecent,
  catalogUrl,
  featuredToday,
  genreLabel,
  launchPath,
  readRecent,
  thumbnailUrl,
} from '../src/lib/catalog.js';

const items = Array.from(
  { length: 40 },
  (_, i) => ({ id: `item-${i}`, wing: i < 30 ? 'play' : 'learn' }) as CatalogItem,
);

it('builds catalog URLs from the filters in use', () => {
  expect(catalogUrl({})).toBe('/api/catalog');
  expect(catalogUrl({ wing: 'play', touchOnly: false, q: '  ' })).toBe('/api/catalog?wing=play');
  expect(catalogUrl({ q: 'red & blue', touchOnly: true })).toBe('/api/catalog?touchOnly=true&q=red+%26+blue');
});

describe('featuredToday', () => {
  const pick = (date: string, profile = 'ada') => featuredToday(items, date, profile).map((item) => item.id);

  it('stays the same all day, then changes', () => {
    const today = pick('2026-06-01');
    expect(new Set(today).size).toBe(6);
    expect(pick('2026-06-01')).toEqual(today);
    expect(pick('2026-06-02')).not.toEqual(today);
    expect(pick('2026-06-01', 'ben')).not.toEqual(today);
  });

  it('mixes the wings and copes with short lists', () => {
    const wings = featuredToday(items, '2026-06-01', 'ada').map((item) => item.wing);
    expect(wings.filter((wing) => wing === 'learn')).toHaveLength(3);
    expect(featuredToday(items.slice(0, 2), '2026-06-01', 'ada')).toHaveLength(2);
    expect(featuredToday([], '2026-06-01', 'ada')).toEqual([]);
  });
});

it('remembers the last six different titles for each child', () => {
  const values = new Map<string, string>();
  const store = {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => void values.set(key, value),
  };
  for (const id of ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'b']) addRecent(store, 'ada', id);
  expect(readRecent(store, 'ada')).toEqual(['b', 'g', 'f', 'e', 'd', 'c']);
  expect(readRecent(store, 'ben')).toEqual([]);
  values.set('kidnet:recent:ben', '{broken');
  expect(readRecent(store, 'ben')).toEqual([]);
});

it('opens stories, encyclopedias, apps and server paths, but nothing off this server', () => {
  const item = {
    slug: 'maze',
    itemType: 'html5_app' as const,
    zimId: null,
    entryPath: 'games/maze/index.html',
  };
  expect(launchPath(item)).toBe('/apps/maze/');
  expect(launchPath({ ...item, itemType: 'story_book', slug: 'moon-fox' })).toBe('/story/moon-fox');
  expect(launchPath({ ...item, itemType: 'zim_archive', zimId: 'vikidia_en' })).toBe(
    '/kiwix/content/vikidia_en/',
  );
  expect(launchPath({ ...item, entryPath: '/apps/maze/play.html' })).toBe('/apps/maze/play.html');
  expect(launchPath({ ...item, entryPath: '//elsewhere.example/x' })).toBe('/apps/maze/');
});

describe('thumbnailUrl', () => {
  it('resolves safe server-relative and pack-relative thumbnail paths', () => {
    expect(thumbnailUrl({ slug: 'maze', thumbnailPath: null })).toBeNull();
    expect(thumbnailUrl({ slug: 'maze', thumbnailPath: '' })).toBeNull();
    expect(thumbnailUrl({ slug: 'maze', thumbnailPath: '/static/maze.png' })).toBe('/static/maze.png');
    expect(thumbnailUrl({ slug: 'maze', thumbnailPath: 'art/thumb.svg' })).toBe('/apps/maze/art/thumb.svg');
    expect(thumbnailUrl({ slug: 'maze', thumbnailPath: 'art/my thumb.png' })).toBe(
      '/apps/maze/art/my%20thumb.png',
    );
  });

  it.each([
    '//evil.example/a.png',
    'https://evil.example/a.png',
    'javascript:alert(1)',
    '../secret.png',
    'art/../secret.png',
    'art/%2e%2e/secret.png',
    'art\\thumb.png',
    'art/thumb\n.png',
    '/bad\\path.png',
    '/bad\r\npath.png',
  ])('rejects unsafe thumbnail path %j', (thumbnailPath) => {
    expect(thumbnailUrl({ slug: 'maze', thumbnailPath })).toBeNull();
  });
});

it('labels genres', () => {
  expect(['retro_flash', 'puzzle-logic'].map(genreLabel)).toEqual(['Retro & Flash', 'Puzzle logic']);
});

describe('readAdminContent', () => {
  it('reads items, pack titles and overrides', () => {
    const { items: read, overrides } = readAdminContent({
      packs: [{ id: 'p1', title: 'Starter Games' }],
      items: [
        {
          id: 'i1',
          title: 'Maze',
          packId: 'p1',
          wing: 'play',
          inputModes: ['touch', 'nose'],
          isEnabledGlobal: false,
          overrides: [{ profileId: 'ada', decision: 'block' }],
        },
      ],
      overrides: [{ profileId: 'ben', contentId: 'i1', decision: 'allow' }],
    });
    expect(read).toMatchObject([{ id: 'i1', pack: 'Starter Games', inputModes: ['touch'], isEnabledGlobal: false }]);
    expect(overrides.get(overrideKey('ada', 'i1'))).toBe('block');
    expect(overrides.get(overrideKey('ben', 'i1'))).toBe('allow');
  });

  it.each([null, 'text', {}, { items: 'none' }, { items: [null, { id: 'x' }] }])('survives %j', (raw) => {
    expect(readAdminContent(raw).items).toEqual([]);
  });
});
