import { execFile } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { createWriteStream } from 'node:fs';
import { mkdir, readFile, rename, rm, stat } from 'node:fs/promises';
import { basename, join } from 'node:path';
import { Readable, Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import {
  ACCESS_LEVELS,
  AGE_TIERS,
  EXECUTION_MODELS,
  INPUT_MODES,
  ITEM_TYPES,
  WINGS,
  slugSchema,
} from '@kidnet/shared';
import { z } from 'zod';
import { sha256File } from './files.js';
import { checkLicense, type LicenseOptions } from './license.js';

export const STORAGE_TIERS = ['starter', 'standard', 'full'] as const;
export type StorageTier = (typeof STORAGE_TIERS)[number];

const httpsUrl = z.url({ protocol: /^https$/ });
const text = z.string().trim().min(1);

/** How a source is fetched, and what proves that it is the reviewed version. */
const deliverySchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('zim'),
    url: httpsUrl.refine((url) => /\/[A-Za-z0-9][A-Za-z0-9._-]*\.zim$/.test(url), 'must name a .zim file'),
    sha256: z.string().regex(/^[0-9a-f]{64}$/),
    sizeBytes: z.int().positive(),
  }),
  z.object({ kind: z.literal('git'), url: httpsUrl, commit: z.string().regex(/^[0-9a-f]{40}$/) }),
  /** Needs a person, for example to choose books. Nothing is downloaded. */
  z.object({ kind: z.literal('manual'), url: httpsUrl }),
]);

const sourceSchema = z
  .object({
    slug: slugSchema,
    title: text.max(48),
    summary: text,
    wing: z.enum(WINGS),
    type: z.enum(ITEM_TYPES),
    genre: text,
    executionModel: z.enum(EXECUTION_MODELS),
    inputModes: z.array(z.enum(INPUT_MODES)).min(1),
    minAge: z.int().min(0).max(18),
    maxAge: z.int().min(0).max(18),
    ageTiers: z.array(z.literal(AGE_TIERS)).min(1),
    accessLevelDefault: z.enum(ACCESS_LEVELS),
    storageTier: z.enum(STORAGE_TIERS),
    /** A smaller edition that this one replaces when its tier is staged. */
    supersedes: slugSchema.optional(),
    /** Checked against the allowlist when staging, so an unusable license can still be recorded. */
    licenseSpdx: text,
    license: text,
    attribution: text,
    sourceUrl: httpsUrl,
    approxSizeMb: z.number().positive(),
    delivery: deliverySchema,
    notes: text,
  })
  .refine((source) => source.maxAge >= source.minAge, 'maxAge must be >= minAge');

export const sourcesLockSchema = z
  .object({ schemaVersion: z.literal(1), sources: z.array(sourceSchema).min(1) })
  .refine(
    ({ sources }) => new Set(sources.map((source) => source.slug)).size === sources.length,
    'source slugs must be unique',
  );
export type LockedSource = z.infer<typeof sourceSchema>;

export const SOURCES_LOCK = fileURLToPath(new URL('../sources.lock.json', import.meta.url));
export const PLAY_SOURCES_LOCK = fileURLToPath(new URL('../play-sources.lock.json', import.meta.url));

export async function loadSources(path: string = SOURCES_LOCK): Promise<LockedSource[]> {
  return sourcesLockSchema.parse(JSON.parse(await readFile(path, 'utf8'))).sources;
}

export interface StagingStep {
  source: LockedSource;
  /** Why the license gate stops this source, or `null` when it may be staged. */
  blocked: string | null;
}

/** Everything in a storage tier. Each tier includes the smaller ones. */
export function planStaging(
  sources: readonly LockedSource[],
  { tier = 'starter', ...license }: LicenseOptions & { tier?: StorageTier } = {},
): StagingStep[] {
  const included = sources.filter(
    (source) => STORAGE_TIERS.indexOf(source.storageTier) <= STORAGE_TIERS.indexOf(tier),
  );
  const steps = included.map((source) => ({
    source,
    blocked: checkLicense(source.licenseSpdx, license)?.message ?? null,
  }));
  // A blocked edition must not take the place of one that can be used.
  const superseded = new Set(steps.filter((step) => !step.blocked).map((step) => step.source.supersedes));
  return steps.filter((step) => !superseded.has(step.source.slug));
}

/**
 * Fetches one source into `outDir`, checking it against its pin. For the build machine only: this
 * is the one place in KidNet that uses the internet. Returns the path, or `null` for manual sources.
 */
export async function stageSource(
  { slug, delivery }: LockedSource,
  outDir: string,
  fetcher: typeof fetch = fetch,
): Promise<string | null> {
  if (delivery.kind === 'manual') return null;

  if (delivery.kind === 'git') {
    const dir = join(outDir, 'sources', `${slug}-${delivery.commit.slice(0, 12)}`);
    if (await stat(dir).catch(() => null)) return dir;
    const partial = `${dir}.${randomUUID()}.partial`;
    await mkdir(partial, { recursive: true });
    const git = (...args: string[]) => promisify(execFile)('git', args, { cwd: partial });
    try {
      await git('init', '--quiet');
      // Git checks the content against the commit id, so the id is the checksum.
      await git('fetch', '--quiet', '--depth', '1', delivery.url, delivery.commit);
      await git('checkout', '--quiet', '--detach', delivery.commit);
      // The history is not content, and its sample hooks would fail the scan.
      await rm(join(partial, '.git'), { recursive: true, force: true, maxRetries: 3 });
      await rename(partial, dir);
    } finally {
      await rm(partial, { recursive: true, force: true, maxRetries: 3 });
    }
    return dir;
  }

  const file = join(outDir, 'zims', basename(new URL(delivery.url).pathname));
  if ((await stat(file).catch(() => null)) && (await sha256File(file)) === delivery.sha256) return file;
  await mkdir(join(outDir, 'zims'), { recursive: true });
  const partial = `${file}.${randomUUID()}.partial`;
  try {
    const response = await fetcher(delivery.url);
    if (!response.ok || !response.body) throw new Error(`${delivery.url} answered ${response.status}`);
    const hash = createHash('sha256');
    const hashing = new Transform({
      transform(chunk: Buffer, _encoding, done) {
        hash.update(chunk);
        done(null, chunk);
      },
    });
    await pipeline(Readable.fromWeb(response.body), hashing, createWriteStream(partial));
    if (hash.digest('hex') !== delivery.sha256) throw new Error(`${slug} does not match its pinned SHA-256`);
    await rename(partial, file);
  } finally {
    await rm(partial, { force: true });
  }
  return file;
}
