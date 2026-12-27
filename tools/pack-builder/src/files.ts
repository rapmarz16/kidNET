import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { lstat, readdir, realpath } from 'node:fs/promises';
import { isAbsolute, join, relative, sep } from 'node:path';
import { isSafeRelativePath } from '@kidnet/shared';
import type { Issue } from './issues.js';

export interface PackFile {
  /** Forward-slash path inside the pack. */
  path: string;
  absolute: string;
  size: number;
}

/**
 * Stricter than the shared rule, because packs are unpacked on several systems: no control
 * characters, and no trailing dots or spaces, which Windows silently removes from names.
 */
export function isPortablePath(path: string): boolean {
  // eslint-disable-next-line no-control-regex
  return isSafeRelativePath(path) && !/[\x00-\x1f\x7f]/.test(path) && !/[. ](?:\/|$)/.test(path);
}

/** Every file under `root`, sorted by path. Links and special files are reported, never followed. */
export async function listFiles(root: string): Promise<{ files: PackFile[]; issues: Issue[] }> {
  const files: PackFile[] = [];
  const issues: Issue[] = [];
  const realRoot = await realpath(root);
  const reject = (path: string, message: string) =>
    issues.push({ severity: 'error', code: 'unsafe-path', path, message });

  const walk = async (dir: string, prefix: string): Promise<void> => {
    for (const name of await readdir(dir)) {
      const absolute = join(dir, name);
      const path = prefix + name;
      const stats = await lstat(absolute);
      if (stats.isSymbolicLink()) {
        const target = await realpath(absolute).catch(() => null);
        const inside = target !== null && isInside(realRoot, target);
        reject(path, inside ? 'links are not allowed in packs' : 'link points outside the pack');
      } else if (!isPortablePath(path)) reject(path, 'file name is not safe on every system');
      else if (stats.isDirectory()) await walk(absolute, `${path}/`);
      else if (stats.isFile()) files.push({ path, absolute, size: stats.size });
      else reject(path, 'only regular files are allowed in packs');
    }
  };
  await walk(realRoot, '');
  files.sort((a, b) => (a.path < b.path ? -1 : 1));
  return { files, issues };
}

function isInside(root: string, target: string): boolean {
  const path = relative(root, target);
  return path !== '..' && !path.startsWith(`..${sep}`) && !isAbsolute(path);
}

export async function sha256File(path: string): Promise<string> {
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(path)) hash.update(chunk as Buffer);
  return hash.digest('hex');
}
