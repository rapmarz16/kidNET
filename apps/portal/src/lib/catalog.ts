import { isSafeRelativePath, type CatalogItem, type CatalogQueryInput, type CatalogResponse, type Wing } from '@kidnet/shared';

export const EMPTY_CATALOG: CatalogResponse = {
  items: [],
  total: 0,
  availableGenres: [],
  availableRuntimes: [],
};

/** Leaves out unset and `false` filters, so equal searches share one cache entry. */
export function catalogUrl(query: CatalogQueryInput): string {
  const params = new URLSearchParams();
  for (const key of ['wing', 'genre', 'runtime', 'touchOnly', 'favorites', 'q'] as const) {
    const value = query[key];
    if (value === undefined || value === null || value === false) continue;
    const text = String(value).trim();
    if (text !== '') params.set(key, text);
  }
  const search = params.toString();
  return search === '' ? '/api/catalog' : `/api/catalog?${search}`;
}

const GENRE_LABELS: Record<string, string> = {
  retro_flash: 'Retro & Flash',
  lan_multiplayer: 'LAN Multiplayer',
};

/** `puzzle-logic` → `Puzzle logic` */
export function genreLabel(genre: string): string {
  const known = GENRE_LABELS[genre];
  if (known) return known;
  const words = genre.replace(/[_-]+/g, ' ').trim();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/** Where a tile opens. The server checks the child's rules again on these paths. */
export function launchPath(
  item: Pick<CatalogItem, 'slug' | 'itemType' | 'zimId' | 'entryPath'>,
): string {
  if (item.itemType === 'story_book') return `/story/${encodeURIComponent(item.slug)}`;
  if (item.zimId) return `/kiwix/content/${encodeURIComponent(item.zimId)}/`;
  if (item.entryPath?.startsWith('/') && !item.entryPath.startsWith('//')) return item.entryPath;
  return `/apps/${encodeURIComponent(item.slug)}/`;
}

/** Safe URL for a catalog tile's thumbnail, or `null` when missing or unsafe. */
export function thumbnailUrl(item: Pick<CatalogItem, 'slug' | 'thumbnailPath'>): string | null {
  const path = item.thumbnailPath;
  if (!path) return null;
  if (path.startsWith('/')) {
    // eslint-disable-next-line no-control-regex
    return !path.startsWith('//') && !/[\\\x00-\x1f\x7f]/.test(path) ? path : null;
  }
  if (!isSafeRelativePath(path)) return null;
  return `/apps/${encodeURIComponent(item.slug)}/${path.split('/').map(encodeURIComponent).join('/')}`;
}

/** FNV-1a, which is plenty to shuffle a shelf. */
function hash(text: string): number {
  let value = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    value = Math.imul(value ^ text.charCodeAt(i), 0x01000193);
  }
  return value >>> 0;
}

/** Up to `count` picks that stay the same all day, change tomorrow, and mix the wings. */
export function featuredToday(
  items: readonly CatalogItem[],
  date: string,
  profileId: string,
  count = 6,
): CatalogItem[] {
  const byWing = new Map<Wing, CatalogItem[]>();
  const shuffled = items
    .map((item) => ({ item, rank: hash(`${date}|${profileId}|${item.id}`) }))
    .sort((a, b) => a.rank - b.rank || a.item.id.localeCompare(b.item.id));
  for (const { item } of shuffled) byWing.set(item.wing, [...(byWing.get(item.wing) ?? []), item]);
  const picks: CatalogItem[] = [];
  for (let round = 0; picks.length < Math.min(count, items.length); round++) {
    for (const group of byWing.values()) {
      const item = group[round];
      if (item && picks.length < count) picks.push(item);
    }
  }
  return picks;
}

// --- Recently played, kept on this device for each child -----------------------

const RECENT_LIMIT = 6;
const recentKey = (profileId: string) => `kidnet:recent:${profileId}`;

type TextStore = Pick<Storage, 'getItem' | 'setItem'>;

export function readRecent(store: TextStore, profileId: string): string[] {
  try {
    const value: unknown = JSON.parse(store.getItem(recentKey(profileId)) ?? '[]');
    return Array.isArray(value)
      ? value.filter((id): id is string => typeof id === 'string').slice(0, RECENT_LIMIT)
      : [];
  } catch {
    return [];
  }
}

export function addRecent(store: TextStore, profileId: string, itemId: string): void {
  const next = [itemId, ...readRecent(store, profileId).filter((id) => id !== itemId)];
  try {
    store.setItem(recentKey(profileId), JSON.stringify(next.slice(0, RECENT_LIMIT)));
  } catch {
    // Storage may be full or blocked. The row is only a convenience.
  }
}
