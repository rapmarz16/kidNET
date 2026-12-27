import { z } from 'zod';
import {
  ACCESS_LEVELS,
  AGE_TIERS,
  BYO_LICENSE,
  EXECUTION_MODELS,
  INPUT_MODES,
  ITEM_TYPES,
  PERSONAL_NON_COMMERCIAL_LICENSES,
  SPDX_ALLOWLIST,
  WINGS,
} from './constants.js';
import { isSafeRelativePath } from './paths.js';

export const SLUG_REGEX = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export const slugSchema = z.string().max(100).regex(SLUG_REGEX, 'must be kebab-case ([a-z0-9-])');

export const relativePathSchema = z
  .string()
  .refine(isSafeRelativePath, 'must be a relative path inside the pack (no "..", leading "/" or "\\")');

const zimIdSchema = z
  .string()
  .regex(/^[A-Za-z0-9_][A-Za-z0-9._-]*$/, 'must be a ZIM filename stem')
  .refine((id) => !id.includes('..'), 'must not contain ".."');

const nonEmptyText = z.string().trim().min(1);

const uniqueNonEmpty = <T extends z.ZodType>(item: T) =>
  z
    .array(item)
    .min(1)
    .refine((values) => new Set(values).size === values.length, 'must not contain duplicates');

export const manifestPackSchema = z.object({
  slug: slugSchema,
  title: nonEmptyText,
  version: z.string().regex(/^\d+\.\d+\.\d+(?:[-+][0-9A-Za-z.+-]+)?$/, 'must be a semantic version'),
  license: nonEmptyText,
  attribution: nonEmptyText,
});

function buildManifestItemSchema<const TLicenses extends readonly [string, ...string[]]>(
  allowedLicenses: TLicenses,
) {
  return z
    .object({
      slug: slugSchema,
      title: nonEmptyText.max(48),
      summary: nonEmptyText,
      wing: z.enum(WINGS),
      type: z.enum(ITEM_TYPES),
      genre: nonEmptyText.nullish(),
      executionModel: z.enum(EXECUTION_MODELS),
      inputModes: uniqueNonEmpty(z.enum(INPUT_MODES)),
      minAge: z.int().min(0).max(18),
      maxAge: z.int().min(0).max(18),
      ageTiers: uniqueNonEmpty(z.literal(AGE_TIERS)),
      accessLevelDefault: z.enum(ACCESS_LEVELS),
      tags: z.array(nonEmptyText).default([]),
      entryPath: relativePathSchema.nullish(),
      zimId: zimIdSchema.nullish(),
      thumbnail: relativePathSchema.nullish(),
      offlineVerified: z.literal(true),
      licenseSpdx: z.enum(allowedLicenses),
      license: nonEmptyText,
      attribution: nonEmptyText,
      sourceUrl: z.url({ protocol: /^https?$/ }).nullish(),
    })
    .superRefine((item, ctx) => {
      if (item.maxAge < item.minAge) {
        ctx.addIssue({ code: 'custom', path: ['maxAge'], message: 'maxAge must be >= minAge' });
      }
      if (item.type === 'zim_archive') {
        if (item.zimId == null) {
          ctx.addIssue({ code: 'custom', path: ['zimId'], message: 'zimId is required for zim_archive' });
        }
      } else if (item.entryPath == null) {
        ctx.addIssue({
          code: 'custom',
          path: ['entryPath'],
          message: 'entryPath is required for non-ZIM items',
        });
      }
    });
}

function buildKidpackManifestSchema<const TLicenses extends readonly [string, ...string[]]>(
  itemSchema: ReturnType<typeof buildManifestItemSchema<TLicenses>>,
) {
  return z.object({
    schemaVersion: z.literal(1),
    pack: manifestPackSchema,
    items: z
      .array(itemSchema)
      .min(1)
      .superRefine((items, ctx) => {
        const seen = new Set<string>();
        items.forEach((item, index) => {
          if (seen.has(item.slug)) {
            ctx.addIssue({
              code: 'custom',
              path: [index, 'slug'],
              message: `duplicate item slug "${item.slug}"`,
            });
          }
          seen.add(item.slug);
        });
      }),
  });
}

const DEFAULT_MANIFEST_LICENSES = [...SPDX_ALLOWLIST, BYO_LICENSE] as const;
const PERSONAL_NC_MANIFEST_LICENSES = [
  ...SPDX_ALLOWLIST,
  BYO_LICENSE,
  ...PERSONAL_NON_COMMERCIAL_LICENSES,
] as const;

export const manifestItemSchema = buildManifestItemSchema(DEFAULT_MANIFEST_LICENSES);
export const kidpackManifestSchema = buildKidpackManifestSchema(manifestItemSchema);

export interface KidpackManifestSchemaOptions {
  /** Allow non-commercial licenses such as `CC-BY-NC-SA-4.0` for personal-only builds (docs/04 §3.2). */
  allowPersonalNonCommercial?: boolean;
}

/**
 * Builds a `.kidpack` manifest schema. Defaults to the strict redistributable SPDX allowlist
 * plus `BYO-LOCAL`; pass `{ allowPersonalNonCommercial: true }` to opt in to `CC-BY-NC-SA-4.0`.
 */
export function createKidpackManifestSchema(options: KidpackManifestSchemaOptions = {}) {
  if (options.allowPersonalNonCommercial) {
    return buildKidpackManifestSchema(buildManifestItemSchema(PERSONAL_NC_MANIFEST_LICENSES));
  }
  return kidpackManifestSchema;
}

export type ManifestPack = z.infer<typeof manifestPackSchema>;
export type ManifestItem = z.infer<typeof manifestItemSchema>;
export type KidpackManifest = z.infer<typeof kidpackManifestSchema>;
