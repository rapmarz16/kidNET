import type { Stats } from 'node:fs';
import { lstat, open, readdir, realpath, stat } from 'node:fs/promises';
import { extname, isAbsolute, join, relative, sep } from 'node:path';
import { USB_FILE_KINDS, isSafeRelativePath, type UsbEntry, type UsbFileKind } from '@kidnet/shared';
import { ApiError } from '../errors.js';

const unsafe = () => new ApiError(400, 'unsafe_path', 'Path must stay inside the USB drive');
const notFound = () => new ApiError(404, 'usb_path_not_found', 'That is not on the USB drive');

export interface UsbPath {
  absolute: string;
  stats: Stats;
}

/** Finds a file or folder on a drive. Links are resolved first, so none can lead off the drive. */
export async function resolveOnDrive(root: string, path: string): Promise<UsbPath> {
  if (path !== '' && !isSafeRelativePath(path)) throw unsafe();
  let realRoot: string;
  let absolute: string;
  let stats: Stats;
  try {
    realRoot = await realpath(root);
    absolute = await realpath(join(realRoot, path));
    stats = await stat(absolute);
  } catch {
    throw notFound();
  }
  const inside = relative(realRoot, absolute);
  if (inside === '..' || inside.startsWith(`..${sep}`) || isAbsolute(inside)) throw unsafe();
  return { absolute, stats };
}

/** Lists one folder. Links, special files and names that cannot be addressed are left out. */
export async function listFolder(root: string, path: string): Promise<UsbEntry[]> {
  const { absolute, stats } = await resolveOnDrive(root, path);
  if (!stats.isDirectory()) throw notFound();
  const entries: UsbEntry[] = [];
  for (const dirent of await readdir(absolute, { withFileTypes: true })) {
    const isDirectory = dirent.isDirectory();
    if ((!isDirectory && !dirent.isFile()) || !isSafeRelativePath(dirent.name)) continue;
    entries.push({
      name: dirent.name,
      path: path === '' ? dirent.name : `${path}/${dirent.name}`,
      type: isDirectory ? 'directory' : 'file',
      sizeBytes: isDirectory ? 0 : (await lstat(join(absolute, dirent.name))).size,
      contentKind: isDirectory ? null : detectKind(dirent.name),
    });
  }
  return entries.sort((a, b) => a.type.localeCompare(b.type) || a.name.localeCompare(b.name));
}

export function detectKind(name: string): UsbFileKind | null {
  const extension = extname(name).slice(1).toLowerCase();
  return USB_FILE_KINDS.find((kind) => kind === extension) ?? null;
}

/** The first bytes of a file, or fewer when it is shorter. */
export async function readHead(path: string, length: number): Promise<Buffer> {
  const handle = await open(path, 'r');
  try {
    const { buffer, bytesRead } = await handle.read(Buffer.alloc(length), 0, length, 0);
    return buffer.subarray(0, bytesRead);
  } finally {
    await handle.close();
  }
}

/** The file name without folders or extension. */
export function stemOf(path: string): string {
  const name = path.split('/').at(-1)!;
  return name.slice(0, name.length - extname(name).length);
}

/** Kebab-case, or `''` when nothing in the text can be used. */
export function slugify(text: string): string {
  return text
    .normalize('NFKD')
    .replace(/\p{M}+/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .slice(0, 80)
    .replace(/^-+|-+$/g, '');
}

/** A readable name for a file, within the catalog's 48 characters. */
export function titleFrom(stem: string): string {
  const words = [...stem.replace(/[\s_-]+/g, ' ').trim()].slice(0, 48).join('').slice(0, 48).trim();
  return words === '' ? 'Untitled' : words[0]!.toUpperCase() + words.slice(1);
}
