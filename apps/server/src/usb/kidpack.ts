import { createReadStream } from 'node:fs';
import { open, rm, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { createGunzip } from 'node:zlib';
import { PackError, extractPack } from '@kidnet/pack-builder';
import { manifestItemSchema, type AgeTier, type ItemType, type KidpackManifest, type Wing } from '@kidnet/shared';
import type { z } from 'zod';
import type { AppContext } from '../context.js';
import { ApiError } from '../errors.js';
import { diskSpace, folderBytes, withSafetyMargin } from '../storage.js';
import { readHead, stemOf } from './files.js';
import { errorIssue, rejected, requireSpace, toUsbIssue, type UsbIssue } from './issues.js';
import { BYO_EXTENSIONS, SHIPPED_PACKS_DIR } from './runtimes.js';
import { Staging, copyDurably } from './staging.js';
import { isZimFile, reloadKiwix, zimOwner } from './zim.js';

export interface KidpackSummary {
  pack: { slug: string; title: string; version: string; license: string; attribution: string; itemCount: number };
  items: Array<{
    slug: string;
    title: string;
    wing: Wing;
    type: ItemType;
    minAge: number;
    maxAge: number;
    ageTiers: AgeTier[];
    licenseSpdx: string;
  }>;
}

export interface KidpackReport extends KidpackSummary {
  sizeBytes: number;
  requiredBytes: number;
  freeBytes: number;
  hasSpace: boolean;
  issues: UsbIssue[];
  canInstall: boolean;
}

/** Enough to find the manifest, which pack-builder always writes first. */
const MAX_PEEK_BYTES = 8 * 1024 * 1024;
const TAR_BLOCK = 512;

/** Reads the manifest of a pack that did not pass, so the parent can see which pack it was. */
async function peekManifest(archive: string): Promise<unknown> {
  const gunzip = createGunzip();
  const file = createReadStream(archive).on('error', (error) => gunzip.destroy(error));
  const chunks: Buffer[] = [];
  let length = 0;
  try {
    for await (const chunk of file.pipe(gunzip)) {
      chunks.push(chunk as Buffer);
      length += (chunk as Buffer).length;
      if (length >= MAX_PEEK_BYTES) break;
    }
  } catch {
    // A damaged archive may still have a readable start.
  } finally {
    file.destroy();
    gunzip.destroy();
  }
  const data = Buffer.concat(chunks);
  for (let offset = 0; offset + TAR_BLOCK <= data.length; ) {
    const field = (start: number, size: number) =>
      data.toString('utf8', offset + start, offset + start + size).split('\0')[0]!;
    const size = parseInt(field(124, 12), 8);
    if (!Number.isSafeInteger(size) || size < 0) return null;
    const start = offset + TAR_BLOCK;
    if (field(0, 100).replace(/^\.\//, '') === 'manifest.json') {
      try {
        return JSON.parse(data.toString('utf8', start, start + size));
      } catch {
        return null;
      }
    }
    offset = start + Math.ceil(size / TAR_BLOCK) * TAR_BLOCK;
  }
  return null;
}

/** Works for any JSON: anything missing or invalid is replaced with something safe to show. */
function summarize(manifest: unknown, path: string): KidpackSummary {
  const record = (value: unknown) =>
    (typeof value === 'object' && value !== null ? value : {}) as Record<string, unknown>;
  const text = (value: unknown, fallback: string) => (typeof value === 'string' && value !== '' ? value : fallback);
  const { shape } = manifestItemSchema;
  const valid = <T>(schema: z.ZodType<T>, value: unknown, fallback: T): T => {
    const parsed = schema.safeParse(value);
    return parsed.success ? parsed.data : fallback;
  };
  const root = record(manifest);
  const pack = record(root.pack);
  const items = (Array.isArray(root.items) ? root.items : []).map((value) => {
    const item = record(value);
    const slug = text(item.slug, 'unknown');
    return {
      slug,
      title: text(item.title, slug),
      wing: valid(shape.wing, item.wing, 'explore'),
      type: valid(shape.type, item.type, 'html5_app'),
      minAge: valid(shape.minAge, item.minAge, 0),
      maxAge: valid(shape.maxAge, item.maxAge, 18),
      ageTiers: valid(shape.ageTiers, item.ageTiers, []),
      licenseSpdx: text(item.licenseSpdx, 'unknown'),
    };
  });
  const slug = text(pack.slug, stemOf(path));
  return {
    pack: {
      slug,
      title: text(pack.title, slug),
      version: text(pack.version, 'unknown'),
      license: text(pack.license, 'unknown'),
      attribution: text(pack.attribution, 'unknown'),
      itemCount: items.length,
    },
    items,
  };
}

/** Unpacked size according to gzip's own footer. Extraction enforces the real size. */
async function unpackedBytes(archive: string, sizeBytes: number): Promise<number> {
  if (sizeBytes < 18 || (await readHead(archive, 2)).toString('hex') !== '1f8b') return sizeBytes;
  const handle = await open(archive, 'r');
  try {
    const { buffer } = await handle.read(Buffer.alloc(4), 0, 4, sizeBytes - 4);
    return Math.max(sizeBytes, buffer.readUInt32LE());
  } finally {
    await handle.close();
  }
}

/** Why a valid pack still cannot be installed on this KidNet. */
async function findConflicts(ctx: AppContext, { pack, items }: KidpackManifest): Promise<UsbIssue[]> {
  const issues: UsbIssue[] = [];
  if (await stat(join(SHIPPED_PACKS_DIR, pack.slug)).catch(() => null)) {
    issues.push(errorIssue('pack-conflict', `"${pack.slug}" is built into KidNet and cannot be replaced`));
  }
  if (pack.slug.startsWith('zim-') || BYO_EXTENSIONS.some((extension) => pack.slug === `byo-${extension}`)) {
    issues.push(errorIssue('pack-conflict', `"${pack.slug}" is a name KidNet uses for your own files`));
  }
  const ownerOf = ctx.db
    .prepare<[string], string>(
      'SELECT p.slug FROM content_items i JOIN content_packs p ON p.id = i.pack_id WHERE i.slug = ?',
    )
    .pluck();
  for (const { slug, zimId } of items) {
    const owner = ownerOf.get(slug) as string | undefined;
    if (owner !== undefined && owner !== pack.slug) {
      issues.push(errorIssue('item-conflict', `"${slug}" already belongs to the pack "${owner}"`));
    }
    const zimPack = zimId == null ? null : zimOwner(ctx, zimId);
    if (zimPack !== null && zimPack !== pack.slug) {
      issues.push(errorIssue('item-conflict', `The archive "${zimId}" already belongs to the pack "${zimPack}"`));
    }
  }
  return issues;
}

/** Unpacks and verifies everything, then throws the result away. */
export async function inspectKidpack(
  ctx: AppContext,
  file: { absolute: string; path: string; sizeBytes: number },
  allowPersonalNc: boolean,
): Promise<KidpackReport> {
  const { packsDir } = ctx.config;
  let requiredBytes = withSafetyMargin(await unpackedBytes(file.absolute, file.sizeBytes));
  const { freeBytes } = diskSpace(packsDir);
  let summary: KidpackSummary | null = null;
  let issues: UsbIssue[] = [];
  if (freeBytes >= requiredBytes) {
    await Staging.run([packsDir], async (area) => {
      try {
        const { manifest, warnings, dir } = await extractPack(file.absolute, area!.newDir, { allowPersonalNc });
        requiredBytes = withSafetyMargin(await folderBytes(dir));
        summary = summarize(manifest, file.path);
        issues = [...(await findConflicts(ctx, manifest)), ...warnings.map(toUsbIssue)];
      } catch (error) {
        if (!(error instanceof PackError)) throw error;
        issues = error.issues.map(toUsbIssue);
      }
    });
  } else {
    issues = [errorIssue('insufficient-space', 'There is not enough free space to check or install this pack')];
  }
  summary ??= summarize(await peekManifest(file.absolute), file.path);
  const hasSpace = freeBytes >= requiredBytes;
  return {
    sizeBytes: file.sizeBytes,
    requiredBytes,
    freeBytes,
    hasSpace,
    ...summary,
    issues,
    canInstall: hasSpace && !issues.some(({ severity }) => severity === 'error'),
  };
}

export async function installKidpack(
  ctx: AppContext,
  file: { absolute: string; sizeBytes: number },
  allowPersonalNc: boolean,
): Promise<{ packId: string; slug: string; title: string; itemCount: number }> {
  const { packsDir, zimsDir } = ctx.config;
  requireSpace(withSafetyMargin(await unpackedBytes(file.absolute, file.sizeBytes)), diskSpace(packsDir).freeBytes);
  let zimCount = 0;
  const installed = await Staging.run([packsDir, zimsDir], async (packs, zims) => {
    const { manifest, dir } = await extractPack(file.absolute, packs!.newDir, { allowPersonalNc }).catch(
      (error: unknown) => {
        throw error instanceof PackError ? rejected(error) : error;
      },
    );
    const [conflict] = await findConflicts(ctx, manifest);
    if (conflict) throw new ApiError(409, conflict.code, conflict.message);

    // kiwix-serve reads one library folder, so archives inside a pack move there.
    for (const zimId of new Set(manifest.items.map((item) => item.zimId))) {
      if (zimId == null) continue;
      const name = `${zimId}.zim`;
      const source = join(dir, 'zims', name);
      const stats = await stat(source).catch(() => null);
      if (!stats) continue;
      if (!(await isZimFile(source))) throw new ApiError(422, 'zim-invalid', `${name} is not a ZIM archive`);
      requireSpace(withSafetyMargin(stats.size), diskSpace(zimsDir).freeBytes);
      await copyDurably(source, join(zims!.newDir, name));
      await rm(source);
      await zims!.swapIn(name);
      zimCount++;
    }
    const { slug, title } = manifest.pack;
    await packs!.swapIn(slug);
    const packId = ctx.registry.registerPack(join(packsDir, slug), 'usb');
    return { packId, slug, title, itemCount: manifest.items.length };
  });
  if (zimCount > 0) await reloadKiwix(ctx);
  return installed;
}
