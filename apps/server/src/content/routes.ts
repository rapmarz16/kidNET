import {
  catalogQuerySchema, idSchema, slugSchema,
  type CatalogItem, type CatalogResponse, type CreditsResponse, type FavoritesResponse,
} from '@kidnet/shared';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { requireChild } from '../auth/guards.js';
import type { AppContext } from '../context.js';
import { ApiError } from '../errors.js';
import { requirePermitted, requireTime } from '../proxy/gate.js';
import { BookmarkStore } from './bookmarks.js';
import { buildCredits } from './credits.js';
import { bookmarkSchema, readStory, type Bookmark, type Story } from './stories.js';
import type { ContentItem } from './store.js';

const favoriteParams = z.object({ contentId: idSchema });
const storyParams = z.object({ slug: slugSchema });

export function registerContentRoutes(app: FastifyInstance, ctx: AppContext): void {
  const { content } = ctx;
  const bookmarks = new BookmarkStore(ctx.db, ctx.clock);

  // --- Catalog and favorites -----------------------------------------------------

  app.get('/api/catalog', (request): CatalogResponse => {
    const child = requireChild(ctx, request);
    return content.catalog(child.profileId, catalogQuerySchema.parse(request.query));
  });

  app.get('/api/catalog/surprise', (request): CatalogItem => {
    const item = content.surprise(requireChild(ctx, request).profileId);
    if (!item) throw new ApiError(404, 'nothing_available', 'There is nothing to explore yet');
    return item;
  });

  const favorites = (profileId: string): FavoritesResponse => ({
    favoriteIds: content.favoriteIds(profileId),
  });

  app.get('/api/favorites', (request) => favorites(requireChild(ctx, request).profileId));

  app.post('/api/favorites/:contentId', (request) => {
    const { profileId } = requireChild(ctx, request);
    const { contentId } = favoriteParams.parse(request.params);
    if (!content.find(contentId)) throw new ApiError(404, 'content_not_found', 'No such content item');
    requirePermitted(ctx, profileId, contentId);
    content.addFavorite(profileId, contentId);
    return favorites(profileId);
  });

  app.delete('/api/favorites/:contentId', (request) => {
    const { profileId } = requireChild(ctx, request);
    content.removeFavorite(profileId, favoriteParams.parse(request.params).contentId);
    return favorites(profileId);
  });

  // --- Story Reader --------------------------------------------------------------

  const findStory = (params: unknown): ContentItem => {
    const item = content.findBySlug(storyParams.parse(params).slug);
    if (item?.itemType !== 'story_book') throw new ApiError(404, 'story_not_found', 'No such story');
    return item;
  };

  app.get('/api/stories/:slug', async (request): Promise<Story> => {
    const child = requireChild(ctx, request);
    const item = findStory(request.params);
    requireTime(ctx, child.profileId, item.wing);
    requirePermitted(ctx, child.profileId, item.id);
    const story = await readStory(item, ctx.config.packsDir);
    ctx.tracker.heartbeat(child.id, { wing: item.wing, itemId: item.id, active: true });
    return { ...story, bookmark: bookmarks.get(child.profileId, item.slug) };
  });

  /** Works after time runs out too, so a child never loses their place at bedtime. */
  app.put('/api/stories/:slug/bookmark', async (request): Promise<{ bookmark: Bookmark }> => {
    const { profileId } = requireChild(ctx, request);
    const item = findStory(request.params);
    requirePermitted(ctx, profileId, item.id);
    const place = bookmarkSchema.parse(request.body);
    const { chapters } = await readStory(item, ctx.config.packsDir);
    if (place.chapterIndex >= chapters.length) {
      throw new ApiError(400, 'bad_request', `This story has ${chapters.length} chapters`);
    }
    return { bookmark: bookmarks.set(profileId, item.slug, place) };
  });

  // --- Credits -------------------------------------------------------------------

  app.get('/api/credits', (): CreditsResponse => buildCredits(content.packs(), content.items()));
}
