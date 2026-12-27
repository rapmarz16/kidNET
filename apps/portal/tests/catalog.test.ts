import type { CatalogItem } from '@kidnet/shared';
import { describe, expect, it } from 'vitest';
import { overrideKey, readAdminContent } from '../src/lib/admin-content.js';
import { addRecent, catalogUrl, featuredToday, genreLabel, launchPath, readRecent } from '../src/lib/catalog.js';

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

it('opens apps, encyclopedias and server paths, but nothing off this server', () => {
  const item = { slug: 'maze', zimId: null, entryPath: 'games/maze/index.html' };
  expect(launchPath(item)).toBe('/apps/maze/');
  expect(launchPath({ ...item, zimId: 'vikidia_en' })).toBe('/kiwix/vikidia_en/');
  expect(launchPath({ ...item, entryPath: '/apps/maze/play.html' })).toBe('/apps/maze/play.html');
  expect(launchPath({ ...item, entryPath: '//elsewhere.example/x' })).toBe('/apps/maze/');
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
