import { copyFile, link, mkdir, readFile, readdir, rename, rm, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { basename, dirname, extname, join } from 'node:path';
import { PackError, scanPack } from '@kidnet/pack-builder';
import {
  BYO_LICENSE,
  isSafeRelativePath,
  kidpackManifestSchema,
  type AccessLevel,
  type AgeTier,
  type InputMode,
  type ItemType,
  type KidpackManifest,
  type ManifestItem,
  type Wing,
} from '@kidnet/shared';
import type { AppContext } from '../context.js';
import { ApiError } from '../errors.js';
import { diskSpace, withSafetyMargin } from '../storage.js';
import type { UsbDrive } from './drives.js';
import { listFolder, readHead, resolveOnDrive, slugify, stemOf, titleFrom } from './files.js';
import { rejected, requireSpace } from './issues.js';
import {
  BYO_EXTENSIONS, RUNTIMES, cartName, copyEngine, engineBytes, gamePage, previewShellUrl, writePlayer,
  type ByoExtension,
} from './runtimes.js';
import { Staging, copyDurably } from './staging.js';

export const MAX_BYO_FILES = 1_000;
const MAX_FOLDER_DEPTH = 8;
const MANIFEST = 'manifest.json';
const CHECKSUMS = 'checksums.sha256';
const LICENSE = 'Bring Your Own Local File';
const ATTRIBUTION = 'Household local game file';

const PACK_TITLES: Readonly<Record<ByoExtension, string>> = {
  swf: 'Our Flash Games',
  sb3: 'Our Scratch Projects',
  tic: 'Our TIC-80 Games',
  wasm: 'Our WASM-4 Games',
};

export interface ByoInstallItem {
  path: string;
  title: string;
  wing: Wing;
  genre?: string | null | undefined;
  inputModes: InputMode[];
  minAge: number;
  maxAge: number;
  ageTiers: AgeTier[];
  accessLevelDefault: AccessLevel;
}

export function byoExtension(path: string): ByoExtension | null {
  const extension = extname(path).slice(1).toLowerCase();
  return BYO_EXTENSIONS.find((known) => known === extension) ?? null;
}

/** Executable signatures rejected for headerless `.tic` cartridges, matching pack-builder. */
const BLOCKED_TIC_HEX = ['7f454c46', '4d5a', '2321', 'feedface', 'feedfacf', 'cefaedfe', 'cffaedfe', 'cafebabe'] as const;

/** Whether the first bytes are those of a real game of this kind, not a program with its name. */
async function hasGameHeader(absolute: string, extension: ByoExtension): Promise<boolean> {
  const head = await readHead(absolute, 4);
  const text = head.toString('latin1');
  switch (extension) {
    case 'swf':
      return /^[FCZ]WS/.test(text);
    case 'sb3':
      return text === 'PK\x03\x04';
    case 'wasm':
      return text === '\0asm';
    case 'tic': {
      // Cartridges have no signature of their own; reject executable headers.
      const hex = head.toString('hex');
      return head.length === 4 && !BLOCKED_TIC_HEX.some((prefix) => hex.startsWith(prefix));
    }
  }
}

interface GameFile {
  path: string;
  absolute: string;
  extension: ByoExtension;
  sizeBytes: number;
}

async function gameFile(drive: UsbDrive, path: string): Promise<GameFile> {
  const extension = byoExtension(path);
  const { absolute, stats } = await resolveOnDrive(drive.mountPath, path);
  if (extension === null || !stats.isFile()) {
    throw new ApiError(400, 'unsupported_file', 'Choose a .swf, .sb3, .tic or .wasm game file');
  }
  if (!(await hasGameHeader(absolute, extension))) {
    throw new ApiError(422, 'game-invalid', `${basename(path)} is not a real .${extension} game file`);
  }
  return { path, absolute, extension, sizeBytes: stats.size };
}

/** Every real game under a folder. Files that only have the name of a game are left out. */
async function gamesIn(drive: UsbDrive, folder: string, depth = 0): Promise<GameFile[]> {
  const games: GameFile[] = [];
  for (const entry of await listFolder(drive.mountPath, folder)) {
    if (games.length >= MAX_BYO_FILES) break;
    if (entry.type === 'directory') {
      if (depth < MAX_FOLDER_DEPTH) games.push(...(await gamesIn(drive, entry.path, depth + 1)));
    } else if (byoExtension(entry.name)) {
      const game = await gameFile(drive, entry.path).catch((error: unknown) => {
        if (error instanceof ApiError) return null;
        throw error;
      });
      if (game) games.push(game);
    }
  }
  return games.slice(0, MAX_BYO_FILES);
}

/** Gives out item slugs that nothing installed uses. */
function slugAllocator(ctx: AppContext): (path: string) => string {
  const isTaken = ctx.db.prepare<[string]>('SELECT 1 FROM content_items WHERE slug = ?');
  const used = new Set<string>();
  return (path) => {
    const base = `byo-${slugify(stemOf(path)) || 'game'}`;
    let slug = base;
    for (let n = 2; used.has(slug) || isTaken.get(slug); n++) slug = `${base}-${n}`;
    used.add(slug);
    return slug;
  };
}

async function requiredFor(ctx: AppContext, games: readonly GameFile[]): Promise<number> {
  let bytes = games.reduce((sum, { sizeBytes }) => sum + sizeBytes, 0);
  for (const extension of new Set(games.map((game) => game.extension))) {
    bytes += await engineBytes(ctx.config.packsDir, extension);
  }
  return withSafetyMargin(bytes);
}

export async function inspectByo(ctx: AppContext, drive: UsbDrive, path: string, isFolder: boolean) {
  const games = isFolder ? await gamesIn(drive, path) : [await gameFile(drive, path)];
  const requiredBytes = await requiredFor(ctx, games);
  const { freeBytes } = diskSpace(ctx.config.packsDir);
  const hasSpace = freeBytes >= requiredBytes;
  const nextSlug = slugAllocator(ctx);
  return {
    freeBytes,
    requiredBytes,
    hasSpace,
    files: games.map((game) => ({
      path: game.path,
      name: basename(game.path),
      ext: game.extension,
      itemType: RUNTIMES[game.extension].itemType,
      sizeBytes: game.sizeBytes,
      suggestedSlug: nextSlug(game.path),
      suggestedTitle: titleFrom(stemOf(game.path)),
      defaultInputModes: [...RUNTIMES[game.extension].inputModes],
      previewUrl: previewShellUrl(game.extension, drive.id, game.path),
    })),
    canInstall: hasSpace && games.length > 0,
  };
}

async function sha256(path: string): Promise<string> {
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(path)) hash.update(chunk as Buffer);
  return hash.digest('hex');
}

/** Files under `dir`, as sorted forward-slash paths. */
async function filesIn(dir: string, prefix = ''): Promise<string[]> {
  const files: string[] = [];
  for (const entry of await readdir(join(dir, prefix), { withFileTypes: true })) {
    const path = `${prefix}${entry.name}`;
    if (entry.isDirectory()) files.push(...(await filesIn(dir, `${path}/`)));
    else if (entry.isFile() && isSafeRelativePath(path)) files.push(path);
  }
  return files.sort();
}

/**
 * Brings the already installed games into the new version of the pack. Hard links cost no space or
 * time, and nothing here ever writes to a linked file.
 */
async function carryOver(from: string, to: string): Promise<ManifestItem[]> {
  let json: string;
  try {
    json = await readFile(join(from, MANIFEST), 'utf8');
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return [];
    throw error;
  }
  const { items } = kidpackManifestSchema.parse(JSON.parse(json)) as KidpackManifest;
  for (const path of await filesIn(from)) {
    if (path === MANIFEST || path === CHECKSUMS || /^(?:shared\/|runtimes\/[^/]+$)/.test(path)) continue;
    await mkdir(dirname(join(to, path)), { recursive: true });
    await link(join(from, path), join(to, path)).catch(() => copyFile(join(from, path), join(to, path)));
  }
  return items as ManifestItem[];
}

function manifestFor(extension: ByoExtension, items: ManifestItem[]): KidpackManifest {
  return {
    schemaVersion: 1,
    pack: {
      slug: `byo-${extension}`,
      title: PACK_TITLES[extension],
      version: '1.0.0',
      license: LICENSE,
      attribution: ATTRIBUTION,
    },
    items: items as KidpackManifest['items'],
  };
}

function toManifestItem(slug: string, extension: ByoExtension, item: ByoInstallItem): ManifestItem {
  const runtime = RUNTIMES[extension];
  return {
    slug,
    title: item.title,
    summary: 'A game your family added from a USB drive.',
    wing: item.wing,
    type: runtime.itemType,
    genre: item.genre === undefined ? runtime.genre : item.genre,
    executionModel: 'client_static',
    inputModes: item.inputModes,
    minAge: item.minAge,
    maxAge: item.maxAge,
    ageTiers: item.ageTiers,
    accessLevelDefault: item.accessLevelDefault,
    tags: ['byo', extension],
    // Its own folder, so kidnet-server's age checks protect the game file as well as the page.
    entryPath: `${slug}/index.html`,
    zimId: null,
    thumbnail: null,
    offlineVerified: true,
    licenseSpdx: BYO_LICENSE,
    license: LICENSE,
    attribution: ATTRIBUTION,
    sourceUrl: null,
  };
}

interface InstalledGame {
  slug: string;
  title: string;
  itemType: ItemType;
}

type Selection = ReadonlyArray<{ game: GameFile; item: ByoInstallItem; index: number }>;

/** Builds the next version of `byo-<extension>` in `dir`: the games it has, plus the new ones. */
async function buildPack(
  ctx: AppContext,
  dir: string,
  extension: ByoExtension,
  selection: Selection,
  nextSlug: (path: string) => string,
): Promise<string[]> {
  const { packsDir } = ctx.config;
  // Checked in a folder of their own, so an engine's own links cannot get a game rejected.
  const fresh = `${dir}.fresh`;
  await mkdir(dir);
  await mkdir(fresh);
  const kept = await carryOver(join(packsDir, `byo-${extension}`), dir);
  const slugByHash = new Map<string, string>();
  for (const { slug } of kept) slugByHash.set(await sha256(join(dir, slug, cartName(extension))), slug);

  const items = new Map<string, ManifestItem>();
  const slugs: string[] = [];
  for (const [position, { game, item }] of selection.entries()) {
    // Copy to local staging first, then re-verify header & hash locally so USB swaps cannot TOCTOU.
    const stagedCopy = join(fresh, `.incoming-${position}`);
    await copyDurably(game.absolute, stagedCopy);
    if (!(await hasGameHeader(stagedCopy, extension))) {
      throw new ApiError(422, 'game-invalid', `${basename(game.path)} is not a real .${extension} game file`);
    }
    // Importing the same file again updates it instead of adding a second copy.
    const hash = await sha256(stagedCopy);
    const slug = slugByHash.get(hash) ?? nextSlug(game.path);
    slugByHash.set(hash, slug);
    slugs.push(slug);
    items.set(slug, toManifestItem(slug, extension, item));
    await rm(join(fresh, slug), { recursive: true, force: true });
    await mkdir(join(fresh, slug));
    await rename(stagedCopy, join(fresh, slug, cartName(extension)));
    await writeFile(join(fresh, slug, 'index.html'), await gamePage(extension, item.title));
  }
  await writePlayer(fresh, extension);
  await writeFile(join(fresh, MANIFEST), JSON.stringify(manifestFor(extension, [...items.values()])));
  const issues = (await scanPack(fresh)).issues.filter(({ severity }) => severity === 'error');
  if (issues.length > 0) throw rejected(new PackError(issues));

  await rm(join(fresh, MANIFEST));
  for (const name of await readdir(fresh)) {
    if (name !== 'runtimes') await rm(join(dir, name), { recursive: true, force: true });
  }
  await mkdir(join(dir, 'runtimes'), { recursive: true });
  for (const path of await filesIn(fresh)) {
    await mkdir(dirname(join(dir, path)), { recursive: true });
    await rename(join(fresh, path), join(dir, path));
  }
  // `cp` would write through the hard links that `carryOver` made.
  const engines = join(dir, 'runtimes', 'engines');
  if ((await engineBytes(packsDir, extension)) > 0) await rm(engines, { recursive: true, force: true });
  await copyEngine(packsDir, dir, extension);

  const all = [...kept.filter(({ slug }) => !items.has(slug)), ...items.values()];
  await writeFile(join(dir, MANIFEST), `${JSON.stringify(manifestFor(extension, all), null, 2)}\n`);
  let checksums = '';
  for (const path of await filesIn(dir)) checksums += `${await sha256(join(dir, path))}  ${path}\n`;
  await writeFile(join(dir, CHECKSUMS), checksums);
  return slugs;
}

/** Installs games into one pack per kind. Either all of them are installed, or none. */
export async function installByo(ctx: AppContext, drive: UsbDrive, items: readonly ByoInstallItem[]) {
  const { packsDir } = ctx.config;
  const selected: Array<Selection[number]> = [];
  for (const [index, item] of items.entries()) {
    selected.push({ index, item, game: await gameFile(drive, item.path) });
  }
  requireSpace(await requiredFor(ctx, selected.map(({ game }) => game)), diskSpace(packsDir).freeBytes);

  const nextSlug = slugAllocator(ctx);
  const installed: InstalledGame[] = [];
  const packIds = new Map<ByoExtension, string>();
  // In the order of the request, so that the first item decides which pack is reported.
  const extensions = [...new Set(selected.map(({ game }) => game.extension))];
  await Staging.run([packsDir], async (area) => {
    for (const extension of extensions) {
      const selection = selected.filter(({ game }) => game.extension === extension);
      const slugs = await buildPack(ctx, join(area!.newDir, `byo-${extension}`), extension, selection, nextSlug);
      selection.forEach(({ index, item }, i) => {
        installed[index] = { slug: slugs[i]!, title: item.title, itemType: RUNTIMES[extension].itemType };
      });
    }
    for (const extension of extensions) await area!.swapIn(`byo-${extension}`);
    // One transaction, so a failure leaves no pack registered whose files were rolled back.
    ctx.db.transaction(() => {
      for (const extension of extensions) {
        packIds.set(extension, ctx.registry.registerPack(join(packsDir, `byo-${extension}`), 'usb'));
      }
    })();
  });
  const first = extensions[0]!;
  const packs = extensions.map((extension) => ({ packId: packIds.get(extension)!, slug: `byo-${extension}` }));
  return { packId: packIds.get(first)!, slug: `byo-${first}`, packs, installedCount: installed.length, items: installed };
}

export async function requireGameFile(drive: UsbDrive, path: string): Promise<GameFile> {
  const extension = byoExtension(path);
  if (extension === null) throw new ApiError(400, 'unsupported_file', 'Only game files can be tested');
  const { absolute, stats } = await resolveOnDrive(drive.mountPath, path);
  if (!stats.isFile()) throw new ApiError(404, 'usb_path_not_found', 'That is not on the USB drive');
  if (!(await hasGameHeader(absolute, extension))) {
    throw new ApiError(422, 'game-invalid', `${basename(path)} is not a real .${extension} game file`);
  }
  return { path, absolute, extension, sizeBytes: stats.size };
}
