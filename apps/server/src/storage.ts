import { statfsSync } from 'node:fs';
import { readdir, stat } from 'node:fs/promises';
import { dirname, join } from 'node:path';

export interface DiskSpace {
  freeBytes: number;
  totalBytes: number;
}

/** Space on the disk that holds `dir`, which may not have been created yet. */
export function diskSpace(dir: string): DiskSpace {
  for (let path = dir; ; path = dirname(path)) {
    try {
      const { bavail, blocks, bsize } = statfsSync(path);
      return { freeBytes: bavail * bsize, totalBytes: blocks * bsize };
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT' || dirname(path) === path) throw error;
    }
  }
}

/** docs/04 §1.3: installing needs 1.25 times the size of what is installed. */
export const withSafetyMargin = (bytes: number) => Math.ceil(bytes * 1.25);

/** Total size of the files under `dir`. Files that vanish while it is counting do not matter. */
export async function folderBytes(dir: string): Promise<number> {
  let total = 0;
  for (const entry of await readdir(dir, { recursive: true, withFileTypes: true }).catch(() => [])) {
    if (entry.isFile()) total += await fileBytes(join(entry.parentPath, entry.name));
  }
  return total;
}

/** `0` when the file does not exist. */
export async function fileBytes(path: string): Promise<number> {
  return (await stat(path).catch(() => null))?.size ?? 0;
}
