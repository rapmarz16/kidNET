import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { lstat, readdir, realpath } from 'node:fs/promises';
import { extname, join, relative, isAbsolute, sep } from 'node:path';
import { USB_FILE_KINDS, isSafeRelativePath, type UsbEntry, type UsbFileKind, type UsbListing } from '@kidnet/shared';
import { ApiError } from '../errors.js';

/** Creates the folder with placeholder files on first run. An existing folder is never touched. */
export function ensureMockUsbDir(root: string): void {
  if (existsSync(root)) return;
  mkdirSync(join(root, 'games'), { recursive: true });
  const samples = [
    'starter-pack-1.0.0.kidpack',
    'vikidia_en_sample.zim',
    'games/classic.swf',
    'games/maze.sb3',
    'games/cart.tic',
    'games/micro.wasm',
  ];
  for (const sample of samples) {
    writeFileSync(join(root, sample), 'Placeholder for the KidNet dev simulator. Not real content.\n');
  }
}

/** Lists one folder of the mock USB drive. Links are skipped, and nothing outside `root` is readable. */
export async function listMockUsb(root: string, path = ''): Promise<UsbListing> {
  if (path !== '' && !isSafeRelativePath(path)) {
    throw new ApiError(400, 'unsafe_path', 'Path must stay inside the USB drive');
  }
  const directory = await resolveInside(root, path);

  const entries: UsbEntry[] = [];
  for (const dirent of await readdir(directory, { withFileTypes: true })) {
    const isDirectory = dirent.isDirectory();
    if ((!isDirectory && !dirent.isFile()) || !isSafeRelativePath(dirent.name)) continue;
    entries.push({
      name: dirent.name,
      path: path === '' ? dirent.name : `${path}/${dirent.name}`,
      type: isDirectory ? 'directory' : 'file',
      sizeBytes: isDirectory ? 0 : (await lstat(join(directory, dirent.name))).size,
      contentKind: isDirectory ? null : detectKind(dirent.name),
    });
  }
  entries.sort((a, b) => a.type.localeCompare(b.type) || a.name.localeCompare(b.name));
  return { path, entries };
}

async function resolveInside(root: string, path: string): Promise<string> {
  const notFound = new ApiError(404, 'usb_path_not_found', 'No such folder on the USB drive');
  let realRoot: string;
  let target: string;
  try {
    realRoot = await realpath(root);
    // Resolving links before the containment check catches a linked parent folder.
    target = await realpath(join(realRoot, path));
    if (!(await lstat(target)).isDirectory()) throw notFound;
  } catch {
    throw notFound;
  }
  const inside = relative(realRoot, target);
  if (inside === '..' || inside.startsWith(`..${sep}`) || isAbsolute(inside)) {
    throw new ApiError(400, 'unsafe_path', 'Path must stay inside the USB drive');
  }
  return target;
}

function detectKind(name: string): UsbFileKind | null {
  const extension = extname(name).slice(1).toLowerCase();
  return USB_FILE_KINDS.find((kind) => kind === extension) ?? null;
}
