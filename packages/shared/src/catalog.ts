import { z } from 'zod';
import {
  ACCESS_LEVELS,
  AGE_TIERS,
  EXECUTION_MODELS,
  INPUT_MODES,
  ITEM_TYPES,
  WINGS,
  type OverrideDecision,
  type Wing,
} from './constants.js';
import { slugSchema } from './manifest.js';
import { idSchema } from './profiles.js';

const emptyToUndefined = <T extends z.ZodType>(schema: T) =>
  z.preprocess((value) => (value === '' ? undefined : value), schema.optional());

/** Parses HTTP query booleans strictly (`true`/`1` or `false`/`0`); empty string is omitted. */
const queryBooleanSchema = z.preprocess((value) => {
  if (value === undefined || value === '') return undefined;
  if (typeof value === 'boolean') return value;
  if (typeof value === 'string') {
    const normalized = value.trim().toLowerCase();
    if (normalized === 'true' || normalized === '1') return true;
    if (normalized === 'false' || normalized === '0') return false;
  }
  return value;
}, z.boolean().optional());

const uniqueValues = <T extends z.ZodType>(item: T) =>
  z
    .array(item)
    .min(1)
    .refine((values) => new Set(values).size === values.length, 'must not contain duplicates');

// --- GET /api/catalog ------------------------------------------------------

/** Query filters for `GET /api/catalog?wing=&genre=&runtime=&touchOnly=&favorites=&q=`. */
export const catalogQuerySchema = z.object({
  wing: emptyToUndefined(z.enum(WINGS)),
  genre: emptyToUndefined(z.string().trim().min(1).max(64)),
  runtime: emptyToUndefined(z.enum(ITEM_TYPES)),
  touchOnly: queryBooleanSchema,
  favorites: queryBooleanSchema,
  q: emptyToUndefined(z.string().trim().min(1).max(120)),
});
export type CatalogQueryInput = z.input<typeof catalogQuerySchema>;
export type CatalogQuery = z.output<typeof catalogQuerySchema>;

/** Policy-filtered catalog item returned to a signed-in child. */
export const catalogItemSchema = z.object({
  id: idSchema,
  packId: idSchema,
  slug: slugSchema,
  title: z.string().min(1),
  summary: z.string().nullable(),
  wing: z.enum(WINGS),
  itemType: z.enum(ITEM_TYPES),
  genre: z.string().nullable(),
  executionModel: z.enum(EXECUTION_MODELS),
  inputModes: z.array(z.enum(INPUT_MODES)),
  minAge: z.int().min(0).max(18),
  maxAge: z.int().min(0).max(18),
  ageTiers: z.array(z.literal(AGE_TIERS)),
  accessLevelDefault: z.enum(ACCESS_LEVELS),
  tags: z.array(z.string()),
  entryPath: z.string().nullable(),
  zimId: z.string().nullable(),
  thumbnailPath: z.string().nullable(),
  licenseSpdx: z.string().min(1),
  isFavorite: z.boolean(),
});
export type CatalogItem = z.infer<typeof catalogItemSchema>;

export const catalogResponseSchema = z.object({
  items: z.array(catalogItemSchema),
  total: z.int().nonnegative(),
  availableGenres: z.array(z.string()),
  availableRuntimes: z.array(z.enum(ITEM_TYPES)),
});
export type CatalogResponse = z.infer<typeof catalogResponseSchema>;

// --- /api/favorites --------------------------------------------------------

export const favoritesResponseSchema = z.object({
  favoriteIds: z.array(idSchema),
});
export type FavoritesResponse = z.infer<typeof favoritesResponseSchema>;

// --- GET /api/credits ------------------------------------------------------

export const creditEntrySchema = z.object({
  id: idSchema,
  slug: slugSchema,
  title: z.string().min(1),
  kind: z.enum(['pack', 'item']),
  wing: z.enum(WINGS).nullable(),
  licenseSpdx: z.string().min(1),
  license: z.string().min(1),
  attribution: z.string().nullable(),
  sourceUrl: z.url({ protocol: /^https?$/ }).nullable(),
});
export type CreditEntry = z.infer<typeof creditEntrySchema>;

export const creditsResponseSchema = z.object({
  entries: z.array(creditEntrySchema),
});
export type CreditsResponse = z.infer<typeof creditsResponseSchema>;

// --- PATCH /api/admin/content/bulk -----------------------------------------

export const adminContentBulkPatchSchema = z
  .object({
    itemIds: uniqueValues(idSchema).refine(
      (ids) => ids.length <= 500,
      'at most 500 items may be updated at once',
    ),
    isEnabledGlobal: z.boolean().optional(),
    genre: z.string().trim().min(1).max(64).nullable().optional(),
    inputModes: uniqueValues(z.enum(INPUT_MODES)).optional(),
    minAge: z.int().min(0).max(18).optional(),
    maxAge: z.int().min(0).max(18).optional(),
    ageTiers: uniqueValues(z.literal(AGE_TIERS)).optional(),
    accessLevelDefault: z.enum(ACCESS_LEVELS).optional(),
  })
  .superRefine((patch, ctx) => {
    const hasChange =
      patch.isEnabledGlobal !== undefined ||
      patch.genre !== undefined ||
      patch.inputModes !== undefined ||
      patch.minAge !== undefined ||
      patch.maxAge !== undefined ||
      patch.ageTiers !== undefined ||
      patch.accessLevelDefault !== undefined;
    if (!hasChange) {
      ctx.addIssue({ code: 'custom', message: 'at least one update field is required' });
    }
    if (patch.minAge !== undefined && patch.maxAge !== undefined && patch.maxAge < patch.minAge) {
      ctx.addIssue({ code: 'custom', path: ['maxAge'], message: 'maxAge must be >= minAge' });
    }
  });
export type AdminContentBulkPatch = z.input<typeof adminContentBulkPatchSchema>;

// --- Pure TS response contracts (zero runtime code for browser bundles) ----

export type ContentPackSource = 'builtin' | 'usb' | 'maintenance';

export interface AdminContentPack {
  id: string;
  slug: string;
  title: string;
  version: string;
  source: ContentPackSource;
  sizeBytes: number;
  license: string;
  attribution: string | null;
  isEnabled: boolean;
  installedAt: string;
  itemCount: number;
}

export interface AdminContentOverride {
  profileId: string;
  decision: OverrideDecision;
  note: string | null;
}

export interface AdminContentItem extends Omit<CatalogItem, 'isFavorite'> {
  packSlug: string;
  license: string;
  attribution: string | null;
  sourceUrl: string | null;
  isEnabledGlobal: boolean;
  overrides: AdminContentOverride[];
}

export interface AdminContentResponse {
  /** Every pack, whatever the filters, so a filter menu can list them all. */
  packs: AdminContentPack[];
  items: AdminContentItem[];
  total: number;
}

export interface AdminContentBulkResult {
  updated: number;
  items: AdminContentItem[];
}

export interface StoryChapter {
  index: number;
  title: string;
  /** Sanitized on the server, so it is safe to insert into the page. */
  html: string;
}

export interface StoryBookmark {
  chapterIndex: number;
  /** How far through the chapter, from 0 to 1. */
  position: number;
  updatedAt: string;
}

export interface Story {
  id: string;
  slug: string;
  wing: Wing;
  title: string;
  author: string | null;
  summary: string | null;
  readingLevel: string;
  chapters: StoryChapter[];
  bookmark: StoryBookmark | null;
}
