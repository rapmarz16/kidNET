// A stand-in for the content registry's routes, big enough to exercise browsing at scale.
const WINGS = ['explore', 'learn', 'play', 'create'];
const GENRES = ['arcade', 'puzzle', 'retro_flash'];

const favorites = new Set(['item-2']);
const items = Array.from({ length: 480 }, (_, i) => ({
  id: `item-${i}`,
  packId: 'starter',
  slug: `item-${i}`,
  title: `${['Moon', 'Turtle', 'Pickle', 'Comet'][i % 4]} Quest ${i}`,
  summary: null,
  wing: WINGS[i % 4],
  itemType: i % 3 === 0 ? 'ruffle_swf' : 'game_html5',
  genre: GENRES[i % 3],
  executionModel: 'client_static',
  inputModes: i % 5 === 0 ? ['keyboard'] : ['touch', 'mouse'],
  minAge: 4,
  maxAge: 18,
  ageTiers: [1, 2, 3, 4],
  accessLevelDefault: 'guided',
  tags: [],
  entryPath: 'index.html',
  zimId: null,
  thumbnailPath: null,
  licenseSpdx: i % 2 === 0 ? 'MIT' : 'AGPL-3.0',
  isEnabledGlobal: true,
}));

export function answerFromFakeCatalog(method, path, params) {
  if (path === '/api/catalog') {
    const wing = items.filter((item) => !params.has('wing') || item.wing === params.get('wing'));
    const found = wing.filter(
      (item) =>
        (!params.has('genre') || item.genre === params.get('genre')) &&
        (!params.has('runtime') || item.itemType === params.get('runtime')) &&
        (params.get('touchOnly') !== 'true' || item.inputModes.includes('touch')) &&
        item.title.toLowerCase().includes((params.get('q') ?? '').toLowerCase()),
    );
    return {
      items: found.map((item) => ({ ...item, isFavorite: favorites.has(item.id) })),
      total: found.length,
      availableGenres: GENRES,
      availableRuntimes: ['game_html5', 'ruffle_swf'],
    };
  }
  if (path.startsWith('/api/favorites/')) {
    favorites[method === 'DELETE' ? 'delete' : 'add'](path.split('/').at(-1));
    return { favoriteIds: [...favorites] };
  }
  if (path === '/api/credits') {
    return {
      entries: [
        { id: 'starter', slug: 'starter', title: 'Starter Games', kind: 'pack', wing: null, licenseSpdx: 'MIT',
          license: 'MIT License', attribution: 'Many kind people', sourceUrl: 'https://example.org/starter' },
      ],
    };
  }
  if (path === '/api/admin/content' && method === 'GET') {
    return {
      packs: [{ id: 'starter', slug: 'starter', title: 'Starter Games', itemCount: items.length }],
      items: items.map((item) => ({ ...item, overrides: [] })),
      total: items.length,
    };
  }
  return null;
}
