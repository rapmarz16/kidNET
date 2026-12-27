import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { createGzip } from 'node:zlib';
import { createWriteStream } from 'node:fs';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { afterEach } from 'vitest';
import { PackError } from '../src/index.js';
import { writeTar } from '../src/tar.js';

const dirs: string[] = [];
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true, maxRetries: 3 });
});

export function tempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), 'kidpack-test-'));
  dirs.push(dir);
  return dir;
}

export const ITEM = {
  slug: 'tiny-game',
  title: 'Tiny Game',
  summary: 'A very small game.',
  wing: 'learn',
  type: 'game_html5',
  genre: 'math',
  executionModel: 'client_static',
  inputModes: ['touch', 'mouse'],
  minAge: 4,
  maxAge: 9,
  ageTiers: [1, 2],
  accessLevelDefault: 'guided',
  tags: ['numbers'],
  entryPath: 'assets/index.html',
  thumbnail: 'assets/thumb.png',
  licenseSpdx: 'MIT' as string | undefined,
  license: 'MIT License',
  attribution: 'Tiny Games',
  sourceUrl: 'https://example.org/tiny-game' as string | null,
};

export const PAGE = '<!doctype html><html><body><script src="game.js"></script></body></html>';

export type Files = Record<string, string | Buffer>;

export function writeFiles(dir: string, files: Files): string {
  for (const [path, content] of Object.entries(files)) {
    mkdirSync(dirname(join(dir, path)), { recursive: true });
    writeFileSync(join(dir, path), content);
  }
  return dir;
}

export function manifestJson(item: Partial<typeof ITEM> = {}): string {
  return JSON.stringify({
    schemaVersion: 1,
    pack: { slug: 'tiny-pack', title: 'Tiny Pack', version: '1.0.0', license: 'Mixed', attribution: 'Tiny' },
    items: [{ ...ITEM, ...item }],
  });
}

/** A source folder that passes every check, plus or minus the given changes. */
export function source(item: Partial<typeof ITEM> = {}, files: Files = {}): string {
  return writeFiles(tempDir(), {
    'manifest.json': manifestJson(item),
    'assets/index.html': PAGE,
    'assets/game.js': 'document.title = "Tiny";',
    'assets/thumb.png': Buffer.alloc(1000, 1),
    ...files,
  });
}

/** An archive with exactly these entries, whatever their names. */
export async function archive(entries: ReadonlyArray<readonly [path: string, content: string]>) {
  const file = join(tempDir(), 'test.kidpack');
  const sources = entries.map(([path, text]) => {
    const content = Buffer.from(text);
    return { path, content, size: content.length };
  });
  await pipeline(Readable.from(writeTar(sources)), createGzip(), createWriteStream(file));
  return file;
}

/** The error codes a rejected pack was given. */
export async function rejection(promise: Promise<unknown>): Promise<string[]> {
  const error = await promise.then(
    () => new Error('expected a rejection'),
    (reason: unknown) => reason,
  );
  if (!(error instanceof PackError)) throw error;
  return [...new Set(error.issues.filter((issue) => issue.severity === 'error').map((issue) => issue.code))];
}
