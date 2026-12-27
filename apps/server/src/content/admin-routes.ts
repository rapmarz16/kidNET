import {
  ITEM_TYPES, WINGS, adminContentBulkPatchSchema, idSchema,
} from '@kidnet/shared';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { z } from 'zod';
import type { AppContext } from '../context.js';
import type { AuditEvent } from '../db/audit.js';
import { ApiError } from '../errors.js';
import { matchesSearch, type ContentItem, type ContentOverride, type ContentPack } from './store.js';

const optional = <T extends z.ZodType>(schema: T) =>
  z.preprocess((value) => (value === '' ? undefined : value), schema.optional());
const text = z.string().trim().min(1).max(120);

const adminContentQuerySchema = z.object({
  packId: optional(idSchema),
  wing: optional(z.enum(WINGS)),
  genre: optional(text),
  runtime: optional(z.enum(ITEM_TYPES)),
  licenseSpdx: optional(text),
  q: optional(text),
});

export interface AdminContentItem extends ContentItem {
  overrides: Array<Omit<ContentOverride, 'contentId'>>;
}

export interface AdminContentList {
  /** Every pack, whatever the filters, so a filter menu can list them all. */
  packs: Array<ContentPack & { itemCount: number }>;
  items: AdminContentItem[];
  total: number;
}

/** `/api/admin/content`. The caller adds these inside the caregiver-only plugin. */
export function registerContentAdminRoutes(
  admin: FastifyInstance,
  { content, registry }: AppContext,
  record: (request: FastifyRequest, event: Omit<AuditEvent, 'caregiverId'>) => void,
): void {
  const withOverrides = (items: readonly ContentItem[]): AdminContentItem[] => {
    const byItem = new Map<string, AdminContentItem['overrides']>();
    for (const { contentId, ...override } of content.overrides()) {
      byItem.set(contentId, [...(byItem.get(contentId) ?? []), override]);
    }
    return items.map((item) => ({ ...item, overrides: byItem.get(item.id) ?? [] }));
  };

  admin.get('/content', (request): AdminContentList => {
    const query = adminContentQuerySchema.parse(request.query);
    const all = content.items();
    const items = all.filter(
      (item) =>
        (!query.packId || item.packId === query.packId) &&
        (!query.wing || item.wing === query.wing) &&
        (!query.genre || item.genre === query.genre) &&
        (!query.runtime || item.itemType === query.runtime) &&
        (!query.licenseSpdx || item.licenseSpdx === query.licenseSpdx) &&
        (!query.q || matchesSearch(item, query.q)),
    );
    const counts = new Map<string, number>();
    for (const { packId } of all) counts.set(packId, (counts.get(packId) ?? 0) + 1);
    const packs = content.packs().map((pack) => ({ ...pack, itemCount: counts.get(pack.id) ?? 0 }));
    return { packs, items: withOverrides(items), total: items.length };
  });

  admin.patch('/content/bulk', (request): { updated: number; items: AdminContentItem[] } => {
    const { itemIds, ...changes } = adminContentBulkPatchSchema.parse(request.body);
    registry.curate(itemIds, changes, () =>
      record(request, { action: 'content_bulk_updated', detail: { itemIds, changes } }),
    );
    return { updated: itemIds.length, items: withOverrides(itemIds.map((id) => content.find(id)!)) };
  });

  admin.patch('/content/:id', (request): AdminContentItem => {
    const { id } = z.object({ id: idSchema }).parse(request.params);
    if (!content.find(id)) throw new ApiError(404, 'content_not_found', 'No such content item');
    // One item is a bulk edit of one. `itemIds` comes last, so the body cannot choose others.
    const { itemIds, ...changes } = adminContentBulkPatchSchema.parse({
      ...z.record(z.string(), z.unknown()).parse(request.body),
      itemIds: [id],
    });
    registry.curate(itemIds, changes, () =>
      record(request, { action: 'content_updated', target: ['content', id], detail: { ...changes } }),
    );
    return withOverrides([content.find(id)!])[0]!;
  });
}
