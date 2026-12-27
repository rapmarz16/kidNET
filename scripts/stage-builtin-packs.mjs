// Idempotently syncs built-in packs from `apps/minisites/packs/*` into KIDNET_PACKS_DIR
// without removing any user-installed packs.
// Usage: node scripts/stage-builtin-packs.mjs [targetDir]
import { cpSync, existsSync, mkdirSync, readdirSync, rmSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO_ROOT = fileURLToPath(new URL('..', import.meta.url));
export const BUILTIN_PACKS_ROOT = join(REPO_ROOT, 'apps', 'minisites', 'packs');

export function defaultPacksDir(env = process.env) {
  return resolve(REPO_ROOT, env.KIDNET_PACKS_DIR || '.dev-data/packs');
}

/**
 * Copies every built-in pack folder containing a `manifest.json` into `targetDir`.
 * Existing user-installed pack folders in `targetDir` are preserved untouched.
 */
export function stageBuiltinPacks(targetDir = defaultPacksDir()) {
  if (!existsSync(BUILTIN_PACKS_ROOT)) return [];
  mkdirSync(targetDir, { recursive: true });
  const staged = [];
  for (const entry of readdirSync(BUILTIN_PACKS_ROOT, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const source = join(BUILTIN_PACKS_ROOT, entry.name);
    if (!existsSync(join(source, 'manifest.json'))) continue;
    const dest = join(targetDir, entry.name);
    rmSync(dest, { recursive: true, force: true });
    cpSync(source, dest, { recursive: true });
    staged.push(entry.name);
  }
  return staged.sort();
}

const invokedPath = process.argv[1] ? resolve(process.argv[1]) : null;
if (invokedPath === fileURLToPath(import.meta.url)) {
  const target = process.argv[2] ? resolve(process.argv[2]) : defaultPacksDir();
  const staged = stageBuiltinPacks(target);
  console.log(`Staged ${staged.length} built-in packs into ${target}: ${staged.join(', ')}`);
}
