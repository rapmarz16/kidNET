import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const portalDistAssets = fileURLToPath(new URL('../../portal/dist/assets/', import.meta.url));
const portalJsBundles = existsSync(portalDistAssets)
  ? readdirSync(portalDistAssets).filter((file) => file.endsWith('.js'))
  : [];

it('keeps shared constants free of imports, so browser bundles never pull in Zod', () => {
  const source = readFileSync(
    new URL('../../../packages/shared/src/constants.ts', import.meta.url),
    'utf8',
  );
  expect(source).not.toMatch(/^\s*(?:import|export .* from)\b/m);
});

describe.skipIf(portalJsBundles.length === 0)('portal dist JS bundles', () => {
  it.each(portalJsBundles)('%s contains zero Zod runtime code', (file) => {
    const bundle = readFileSync(join(portalDistAssets, file), 'utf8');
    expect(bundle).not.toMatch(/\bZodError\b|\bZodObject\b|\bZodType\b|zod\/v4/);
  });
});
