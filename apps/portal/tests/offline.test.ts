import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const root = fileURLToPath(new URL('..', import.meta.url));
const sourceFiles = [
  'index.html',
  ...readdirSync(join(root, 'src'), { recursive: true, encoding: 'utf8' })
    .filter((file) => /\.(tsx?|css)$/.test(file))
    .map((file) => join('src', file)),
];

const distDir = join(root, 'dist');
const distFiles = existsSync(distDir)
  ? readdirSync(distDir, { recursive: true, encoding: 'utf8' })
      .filter((file) => /\.(html|css|js|svg)$/.test(file))
      .map((file) => join('dist', file))
  : [];

/**
 * Standard W3C XML namespace URIs (used by SVG and React DOM createElementNS, never fetched)
 * and React's production minified error message text string (never fetched).
 */
const ALLOWED_NON_NETWORK_URLS = new Set([
  'http://www.w3.org/2000/svg',
  'http://www.w3.org/1998/Math/MathML',
  'http://www.w3.org/1999/xlink',
  'http://www.w3.org/XML/1998/namespace',
  'https://react.dev/errors/',
]);

function findExternalUrls(content: string): string[] {
  const matches = content.match(/https?:\/\/[^"'`<>\s)]+/g) ?? [];
  return matches.filter((url) => !ALLOWED_NON_NETWORK_URLS.has(url));
}

describe('portal source', () => {
  it.each(sourceFiles)('%s refers to no external host', (file) => {
    expect(readFileSync(join(root, file), 'utf8')).not.toMatch(
      /https?:\/\/|url\(\s*['"]?\/\/|(src|href)="\/\//,
    );
  });
});

describe.skipIf(distFiles.length === 0)('portal built dist', () => {
  it.each(distFiles)('%s contains zero external network URLs', (file) => {
    const content = readFileSync(join(root, file), 'utf8');
    expect(findExternalUrls(content)).toEqual([]);
    expect(content).not.toMatch(/url\(\s*['"]?\/\/|(src|href)="\/\//);
  });
});
