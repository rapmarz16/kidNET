import { describe, expect, it } from 'vitest';
import {
  ITEM_TYPES,
  SPDX_ALLOWLIST,
  createKidpackManifestSchema,
  isSafeRelativePath,
  kidpackManifestSchema,
} from '../src/index.js';

/** The example from docs/04 §1.1. */
const item = {
  slug: 'pocket-museum-dinosaurs',
  title: 'Dino Bone Hall',
  summary: 'Explore prehistoric fossils, timelines, and dig-site clues linked to Vikidia.',
  wing: 'explore',
  type: 'museum',
  genre: 'science',
  executionModel: 'client_static',
  inputModes: ['touch', 'mouse'],
  minAge: 5,
  maxAge: 14,
  ageTiers: [1, 2, 3, 4],
  accessLevelDefault: 'guided',
  tags: ['dinosaurs', 'science', 'history', 'museum'],
  entryPath: 'museums/dinosaurs/index.html',
  zimId: null,
  thumbnail: 'museums/dinosaurs/thumb.png',
  offlineVerified: true,
  licenseSpdx: 'CC-BY-SA-4.0',
  license: 'CC-BY-SA-4.0',
  attribution: 'KidNet-Pi Original Exhibits',
  sourceUrl: null,
};
const zim = { ...item, type: 'zim_archive', executionModel: 'kiwix_proxy', entryPath: null, zimId: 'vikidia_en' };
const pack = {
  slug: 'explore-starter-pack',
  title: 'Starter Explore Mini-Sites',
  version: '1.0.0',
  license: 'CC-BY-SA-4.0 / MIT',
  attribution: 'Original KidNet-Pi content & OpenStreetMap contributors',
};

const manifest = (...items: unknown[]) => ({ schemaVersion: 1, pack, items });
const accepts = (value: unknown) => kidpackManifestSchema.safeParse(value).success;

describe('kidpack manifest', () => {
  it('accepts the documented example unchanged', () => {
    expect(kidpackManifestSchema.parse(manifest(item))).toEqual(manifest(item));
  });

  it('knows all 17 item types', () => {
    expect(new Set(ITEM_TYPES).size).toBe(17);
  });

  it.each(ITEM_TYPES)('accepts item type %s', (type) => {
    expect(accepts(manifest(type === 'zim_archive' ? zim : { ...item, type }))).toBe(true);
  });

  it.each([...SPDX_ALLOWLIST, 'BYO-LOCAL'])('accepts license %s', (licenseSpdx) => {
    expect(accepts(manifest({ ...item, licenseSpdx }))).toBe(true);
  });

  it('accepts equal minimum and maximum ages', () => {
    expect(accepts(manifest({ ...item, minAge: 7, maxAge: 7 }))).toBe(true);
  });

  it.each([
    ['unknown item type', { type: 'exe' }],
    ['unknown wing', { wing: 'shop' }],
    ['non-commercial license', { licenseSpdx: 'CC-BY-NC-SA-4.0' }],
    ['uppercase slug', { slug: 'Dino_Hall' }],
    ['title over 48 characters', { title: 'x'.repeat(49) }],
    ['maxAge below minAge', { minAge: 9, maxAge: 5 }],
    ['age over 18', { maxAge: 19 }],
    ['no input modes', { inputModes: [] }],
    ['repeated input mode', { inputModes: ['touch', 'touch'] }],
    ['unknown age tier', { ageTiers: [5] }],
    ['unverified content', { offlineVerified: false }],
    ['missing entryPath', { entryPath: null }],
    ['traversal in entryPath', { entryPath: '../secret.html' }],
    ['traversal in thumbnail', { thumbnail: 'a/../../thumb.png' }],
    ['script sourceUrl', { sourceUrl: 'javascript:alert(1)' }],
  ])('rejects %s', (_label, change) => {
    expect(accepts(manifest({ ...item, ...change }))).toBe(false);
  });

  it('requires a safe zimId for ZIM archives, but no entryPath', () => {
    expect(accepts(manifest(zim))).toBe(true);
    expect(accepts(manifest({ ...zim, zimId: null }))).toBe(false);
    expect(accepts(manifest({ ...zim, zimId: '../etc/passwd' }))).toBe(false);
  });

  it('rejects duplicate slugs, empty packs and unknown schema versions', () => {
    expect(accepts(manifest(item, item))).toBe(false);
    expect(accepts(manifest())).toBe(false);
    expect(accepts({ ...manifest(item), schemaVersion: 2 })).toBe(false);
  });

  it('allows CC-BY-NC-SA-4.0 only when personal non-commercial mode is explicitly opted in', () => {
    const ncManifest = manifest({ ...item, licenseSpdx: 'CC-BY-NC-SA-4.0', license: 'CC-BY-NC-SA-4.0' });
    expect(kidpackManifestSchema.safeParse(ncManifest).success).toBe(false);
    expect(createKidpackManifestSchema().safeParse(ncManifest).success).toBe(false);
    expect(createKidpackManifestSchema({ allowPersonalNonCommercial: false }).safeParse(ncManifest).success).toBe(
      false,
    );
    expect(createKidpackManifestSchema({ allowPersonalNonCommercial: true }).parse(ncManifest)).toEqual(ncManifest);
  });
});

describe('isSafeRelativePath', () => {
  it.each(['index.html', 'a/b/index.html', 'a..b/file', '.well-known/x', '100%.html', 'my game/a b.swf'])(
    'accepts %s',
    (path) => expect(isSafeRelativePath(path)).toBe(true),
  );

  it.each([
    '',
    '..',
    '../x',
    'a/../../x',
    './x',
    '/etc/passwd',
    'a//b',
    'a/',
    'C:/x',
    'C:x',
    '\\\\host\\share',
    'a\\..\\b',
    'http://example.com/x',
    '%2e%2e/x',
    'a/%2e%2e%2fx',
    '%5c..',
    'a\0b',
  ])('rejects %j', (path) => expect(isSafeRelativePath(path)).toBe(false));
});
