import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiFailure, api, isMissing, orWhenMissing } from '../src/api.js';
import { PARENT_TABS, parentPath } from '../src/lib/parent-tabs.js';
import { parseRoute } from '../src/navigation.js';

const respond = (body: string, init: ResponseInit) =>
  vi.stubGlobal('fetch', vi.fn(async () => new Response(body, init)));
const failure = (code: string) => JSON.stringify({ error: { code, message: `Message for ${code}` } });

afterEach(() => vi.unstubAllGlobals());

describe('features this KidNet does not have yet', () => {
  it('fall back on 404', async () => {
    respond(failure('not_found'), { status: 404 });
    await expect(orWhenMissing(api.catalog({}), 'nothing yet')).resolves.toBe('nothing yet');
  });

  it('fall back when the web server answers with the portal page', async () => {
    respond('<!doctype html>', { status: 200 });
    await expect(orWhenMissing(api.credits(), 'nothing yet')).resolves.toBe('nothing yet');
  });

  it('do not hide real failures', async () => {
    respond(failure('internal_error'), { status: 500 });
    await expect(orWhenMissing(api.credits(), null)).rejects.toThrow('Message for internal_error');
  });
});

it('reports how long a lockout lasts', async () => {
  respond(failure('rate_limited'), { status: 429, headers: { 'retry-after': '42' } });
  await expect(api.parentLogin('guess')).rejects.toMatchObject({ status: 429, retryAfterSeconds: 42 });
});

it('explains an unreachable server', async () => {
  vi.stubGlobal('fetch', vi.fn(async () => Promise.reject(new TypeError('Failed to fetch'))));
  const error = await api.health().catch((reason: unknown) => reason);
  expect(error).toBeInstanceOf(ApiFailure);
  expect(isMissing(error)).toBe(false);
  expect((error as Error).message).toMatch(/Wi-Fi/);
});

it('routes every page', () => {
  expect(parseRoute('/')).toEqual({ page: 'home' });
  expect(parseRoute('/setup/')).toEqual({ page: 'setup' });
  expect(parseRoute('/search')).toEqual({ page: 'search' });
  expect(parseRoute('/wing/play')).toEqual({ page: 'wing', wing: 'play' });
  expect(parseRoute('/story/moon-fox')).toEqual({ page: 'story', slug: 'moon-fox' });
  for (const { id } of PARENT_TABS) expect(parseRoute(parentPath(id))).toEqual({ page: 'parent', tab: id });
  for (const path of [
    '/wing',
    '/wing/tv',
    '/story',
    '/story/Bad_Slug',
    '/story/moon-fox/extra',
    '/story/%zz',
    '/parent/nope',
    '/credits/x',
    '/search/x',
    '/parent/system/x',
    '/huh',
  ]) {
    expect(parseRoute(path)).toEqual({ page: 'not-found' });
  }
});

it('passes keepalive when saving a story bookmark on exit', async () => {
  const mockFetch = vi.fn(async () =>
    new Response(JSON.stringify({ bookmark: { chapterIndex: 1, position: 0.4, updatedAt: '2026-01-01T00:00:00Z' } }), {
      status: 200,
    }),
  );
  vi.stubGlobal('fetch', mockFetch);
  await api.saveStoryBookmark('moon-fox', { chapterIndex: 1, position: 0.4 }, { keepalive: true });
  expect(mockFetch).toHaveBeenCalledWith(
    '/api/stories/moon-fox/bookmark',
    expect.objectContaining({ method: 'PUT', keepalive: true }),
  );
});
