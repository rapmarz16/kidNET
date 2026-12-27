import { randomBytes } from 'node:crypto';
import { chmodSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';

const KEY_BYTES = 32;

/**
 * Loads the cookie-signing key, creating it on first boot. A file of the wrong size, e.g. after a
 * power cut, is replaced: that only signs everyone out, while refusing to start would need a repair.
 */
export function loadSecretKey(path: string): Buffer {
  let key: Buffer | null = null;
  try {
    key = readFileSync(path);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
  }
  if (key?.length !== KEY_BYTES) {
    key = randomBytes(KEY_BYTES);
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, key, { mode: 0o600 });
  }
  if (process.platform !== 'win32') chmodSync(path, 0o600);
  return key;
}
