import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import type { ManifestItem } from '@kidnet/shared';

export type Files = Record<string, string | Buffer>;

export function manifestItem(slug: string, fields: Partial<ManifestItem> = {}): ManifestItem {
  return {
    slug,
    title: slug,
    summary: `All about ${slug}`,
    wing: 'learn',
    type: 'html5_app',
    genre: 'math',
    executionModel: 'client_static',
    inputModes: ['touch', 'mouse'],
    minAge: 4,
    maxAge: 18,
    ageTiers: [1, 2, 3, 4],
    accessLevelDefault: 'guided',
    tags: [],
    entryPath: `${slug}/index.html`,
    offlineVerified: true,
    licenseSpdx: 'MIT',
    license: 'MIT License',
    attribution: `${slug} authors`,
    ...fields,
  };
}

/** Writes an installed pack. Every entry file exists unless `files` says otherwise. */
export function writePack(packsDir: string, slug: string, items: ManifestItem[], files: Files = {}): string {
  const dir = join(packsDir, slug);
  const pack = { slug, title: `The ${slug}`, version: '1.0.0', license: 'Mixed', attribution: 'Everyone' };
  const entries = items.flatMap(({ entryPath }) => (entryPath ? [[entryPath, `<p>${entryPath}</p>`]] : []));
  const all: Files = {
    'manifest.json': JSON.stringify({ schemaVersion: 1, pack, items }),
    ...Object.fromEntries(entries),
    ...files,
  };
  for (const [path, content] of Object.entries(all)) {
    mkdirSync(dirname(join(dir, path)), { recursive: true });
    writeFileSync(join(dir, path), content);
  }
  return dir;
}

export const zimItem = (slug: string, zimId: string, fields: Partial<ManifestItem> = {}) =>
  manifestItem(slug, { type: 'zim_archive', executionModel: 'kiwix_proxy', entryPath: null, zimId, ...fields });
