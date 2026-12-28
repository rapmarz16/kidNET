import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import {
  BYO_LICENSE,
  PERSONAL_NON_COMMERCIAL_LICENSES,
  isAllowedSpdx,
  type AccessLevel,
  type AgeTier,
  type KidpackManifest,
} from '@kidnet/shared';
import type { AppContext } from '../context.js';
import { ApiError } from '../errors.js';
import { diskSpace, withSafetyMargin } from '../storage.js';
import { readHead, slugify, stemOf, titleFrom } from './files.js';
import { errorIssue, requireSpace, type UsbIssue } from './issues.js';
import { Staging, copyDurably } from './staging.js';

/** `ZIM\x04`, the first four bytes of every ZIM file. */
const ZIM_MAGIC = '5a494d04';

export interface ZimFile {
  absolute: string;
  path: string;
  sizeBytes: number;
}

export interface ZimMetadata {
  title: string;
  summary?: string | undefined;
  minAge: number;
  maxAge: number;
  ageTiers: AgeTier[];
  accessLevelDefault: AccessLevel;
  license?: string | undefined;
  attribution?: string | undefined;
}

export async function isZimFile(path: string): Promise<boolean> {
  return (await readHead(path, 4)).toString('hex') === ZIM_MAGIC;
}

/** The file name kiwix-serve will use in addresses. */
function safeZimId(path: string): string {
  const stem = stemOf(path)
    .normalize('NFKD')
    .replace(/\p{M}+/gu, '')
    .replace(/[^A-Za-z0-9._-]+/g, '_')
    .replace(/\.{2,}/g, '.')
    .replace(/^[^A-Za-z0-9]+/, '')
    .slice(0, 90)
    .replace(/[._-]+$/, '');
  return stem === '' ? 'archive' : stem;
}

const packSlugFor = (zimId: string) => `zim-${slugify(zimId)}`;

/** The pack that a ZIM id belongs to, or `null`. */
export function zimOwner(ctx: AppContext, zimId: string): string | null {
  const slug = ctx.db
    .prepare<[string], string>(
      'SELECT p.slug FROM content_items i JOIN content_packs p ON p.id = i.pack_id WHERE i.zim_id = ?',
    )
    .pluck()
    .get(zimId);
  return (slug as string | undefined) ?? null;
}

function findConflict(ctx: AppContext, zimId: string): string | null {
  const slug = packSlugFor(zimId);
  const owner = zimOwner(ctx, zimId);
  if (owner !== null && owner !== slug) return `"${zimId}" already belongs to the pack "${owner}"`;
  // Names that differ only in capitals or punctuation would share one pack.
  const other = ctx.db
    .prepare<[string, string], string>(
      `SELECT i.zim_id FROM content_items i JOIN content_packs p ON p.id = i.pack_id
       WHERE (p.slug = ? OR i.slug = ?)`,
    )
    .pluck()
    .get(slug, slug) as string | null | undefined;
  return other === undefined || other === zimId
    ? null
    : `The name is too close to "${other ?? slug}", which is already installed. Rename the file first`;
}

export async function inspectZim(ctx: AppContext, file: ZimFile) {
  const requiredBytes = withSafetyMargin(file.sizeBytes);
  const { freeBytes } = diskSpace(ctx.config.zimsDir);
  const hasSpace = freeBytes >= requiredBytes;
  const validMagic = await isZimFile(file.absolute);
  const suggestedZimId = safeZimId(file.path);
  const issues: UsbIssue[] = [];
  if (!validMagic) issues.push(errorIssue('zim-invalid', 'This file is not a ZIM archive, or it is damaged'));
  if (!hasSpace) issues.push(errorIssue('insufficient-space', 'There is not enough free space for this archive'));
  const conflict = findConflict(ctx, suggestedZimId);
  if (conflict !== null) issues.push(errorIssue('item-conflict', conflict));
  return {
    sizeBytes: file.sizeBytes,
    requiredBytes,
    freeBytes,
    hasSpace,
    suggestedZimId,
    suggestedTitle: titleFrom(stemOf(file.path)),
    validMagic,
    issues,
    canInstall: issues.length === 0,
  };
}

function wrapperManifest(slug: string, zimId: string, meta: ZimMetadata): KidpackManifest {
  const license = meta.license ?? 'Bring Your Own Local File';
  const attribution = meta.attribution ?? 'Household local archive file';
  const isSpdx =
    isAllowedSpdx(license) || (PERSONAL_NON_COMMERCIAL_LICENSES as readonly string[]).includes(license);
  return {
    schemaVersion: 1,
    pack: { slug, title: meta.title, version: '1.0.0', license, attribution },
    items: [
      {
        slug,
        title: meta.title,
        summary: meta.summary ?? 'An offline library added by your family.',
        wing: 'learn',
        type: 'zim_archive',
        genre: null,
        executionModel: 'kiwix_proxy',
        inputModes: ['touch', 'mouse'],
        minAge: meta.minAge,
        maxAge: meta.maxAge,
        ageTiers: meta.ageTiers,
        accessLevelDefault: meta.accessLevelDefault,
        tags: ['zim'],
        entryPath: null,
        zimId,
        thumbnail: null,
        offlineVerified: true,
        licenseSpdx: (isSpdx ? license : BYO_LICENSE) as typeof BYO_LICENSE,
        license,
        attribution,
        sourceUrl: null,
      },
    ],
  };
}

export async function installZim(ctx: AppContext, file: ZimFile, meta: ZimMetadata) {
  const { packsDir, zimsDir } = ctx.config;
  if (!(await isZimFile(file.absolute))) {
    throw new ApiError(422, 'zim-invalid', 'This file is not a ZIM archive, or it is damaged');
  }
  const zimId = safeZimId(file.path);
  const conflict = findConflict(ctx, zimId);
  if (conflict !== null) throw new ApiError(409, 'item-conflict', conflict);
  requireSpace(withSafetyMargin(file.sizeBytes), diskSpace(zimsDir).freeBytes);

  const slug = packSlugFor(zimId);
  const packId = await Staging.run([zimsDir, packsDir], async (zims, packs) => {
    await copyDurably(file.absolute, join(zims!.newDir, `${zimId}.zim`));
    const wrapper = join(packs!.newDir, slug);
    await mkdir(wrapper);
    await writeFile(
      join(wrapper, 'manifest.json'),
      `${JSON.stringify(wrapperManifest(slug, zimId, meta), null, 2)}\n`,
    );
    await zims!.swapIn(`${zimId}.zim`);
    await packs!.swapIn(slug);
    return ctx.registry.registerPack(join(packsDir, slug), 'usb');
  });
  return { packId, slug, zimId, kiwixReloaded: await reloadKiwix(ctx) };
}

/** False when there is no reload command or it failed. The archive then appears after a restart. */
export async function reloadKiwix(ctx: AppContext): Promise<boolean> {
  const command = ctx.config.kiwixReloadCommand;
  if (command === null) return false;
  try {
    await ctx.runCommand(command, []);
    return true;
  } catch (error) {
    ctx.audit.record({ action: 'kiwix_reload_failed', detail: { message: (error as Error).message.slice(0, 200) } });
    return false;
  }
}
