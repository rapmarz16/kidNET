import { describe, expect, it } from 'vitest';
import {
  AGE_TIERS,
  AGE_TIER_DEFAULTS,
  AGE_TIER_INFO,
  adminContentBulkPatchSchema,
  ageTierForAge,
  catalogItemSchema,
  catalogQuerySchema,
  catalogResponseSchema,
  clockTimeSchema,
  createProfileSchema,
  creditEntrySchema,
  creditsResponseSchema,
  favoritesResponseSchema,
  scheduleSchema,
  sessionServerMessageSchema,
  setupCompleteSchema,
  timezoneSchema,
  updateDeviceSchema,
  updateProfileSchema,
} from '../src/index.js';

describe('constants', () => {
  it('map ages to tiers and give the documented defaults', () => {
    for (const tier of AGE_TIERS) {
      expect(ageTierForAge(AGE_TIER_INFO[tier].minAge)).toBe(tier);
      expect(ageTierForAge(AGE_TIER_INFO[tier].maxAge ?? 18)).toBe(tier);
    }
    expect(ageTierForAge(2)).toBe(1);
    const defaults = AGE_TIERS.map((tier) => AGE_TIER_DEFAULTS[tier]);
    expect(defaults.map((d) => [d.accessLevel, d.weekdayMinutes, d.weekendMinutes])).toEqual([
      ['guided', 30, 45], ['standard', 60, 90], ['standard', 90, 120], ['expanded', 120, 150],
    ]);
  });
});

describe('profile requests', () => {
  const kid = { name: 'Ada', avatarKey: 'fox', pin: '1234' };

  it('need an age tier or a birth year', () => {
    expect(createProfileSchema.safeParse(kid).success).toBe(false);
    expect(createProfileSchema.safeParse({ ...kid, birthYear: null }).success).toBe(false);
    expect(createProfileSchema.safeParse({ ...kid, birthYear: 2018 }).success).toBe(true);
    expect(createProfileSchema.safeParse({ ...kid, ageTier: 1 }).success).toBe(true);
  });

  it('do not invent values for omitted fields', () => {
    expect(updateProfileSchema.parse({ name: ' Ada ' })).toEqual({ name: 'Ada' });
    expect(updateProfileSchema.safeParse({}).success).toBe(false);
  });

  it.each([
    [{ mon: [['07:00', '19:30']], tue: [], sat: [['20:00', '24:00']] }, true],
    [{}, true],
    [{ mon: [['7:00', '19:30']] }, false],
    [{ mon: [['19:30', '07:00']] }, false],
    [{ mon: [['07:00', '07:00']] }, false],
    [{ mon: [['07:00', '25:00']] }, false],
    [{ monday: [] }, false],
  ])('schedule %j is valid: %s', (schedule, valid) => {
    expect(scheduleSchema.safeParse(schedule).success).toBe(valid);
  });
});

describe('setup, clock and device requests', () => {
  it.each([
    ['Europe/Paris', true], ['UTC', true], ['America/Argentina/Buenos_Aires', true],
    ['', false], ['+02:00', false], ['Europe/Atlantis', false],
  ])('time zone "%s" is valid: %s', (zone, valid) => {
    expect(timezoneSchema.safeParse(zone).success).toBe(valid);
  });

  it('only accepts plausible, unambiguous clock times', () => {
    expect(clockTimeSchema.safeParse('2026-07-15T12:00:00+02:00').success).toBe(true);
    expect(clockTimeSchema.safeParse('2026-07-15T12:00:00').success).toBe(false);
    expect(clockTimeSchema.safeParse('1999-01-01T00:00:00Z').success).toBe(false);
  });

  it('fills setup defaults and limits the SSID to 32 bytes', () => {
    const setup = { passcode: 'secret', ssid: 'é'.repeat(16), timezone: 'UTC' };
    expect(setupCompleteSchema.parse(setup)).toMatchObject({ caregiverName: 'Parent', profiles: [] });
    expect(setupCompleteSchema.safeParse({ ...setup, ssid: 'é'.repeat(17) }).success).toBe(false);
  });

  it('distinguishes clearing a binding from leaving it alone', () => {
    expect(updateDeviceSchema.parse({ id: 'd', boundProfileId: null })).toEqual({ id: 'd', boundProfileId: null });
    expect(updateDeviceSchema.parse({ id: 'd' })).toEqual({ id: 'd' });
  });

  it('types the family board', () => {
    const system = { clockIso: '2026-01-01T00:00:00.000Z', timezone: 'UTC', uptimeSeconds: 1 };
    const update = { type: 'parent_board_update', board: { children: [], system } };
    expect(sessionServerMessageSchema.parse(update)).toEqual(update);
    expect(sessionServerMessageSchema.safeParse({ ...update, board: {} }).success).toBe(false);
  });
});

describe('catalog, favorites, credits and bulk admin contracts', () => {
  it('parses catalog query filters and strict query booleans', () => {
    expect(
      catalogQuerySchema.parse({
        wing: 'play',
        genre: ' puzzle ',
        runtime: 'ruffle_swf',
        touchOnly: 'true',
        favorites: '0',
        q: ' blocks ',
      }),
    ).toEqual({
      wing: 'play',
      genre: 'puzzle',
      runtime: 'ruffle_swf',
      touchOnly: true,
      favorites: false,
      q: 'blocks',
    });
    expect(
      catalogQuerySchema.parse({ wing: '', genre: '', runtime: '', touchOnly: '', favorites: '', q: '' }),
    ).toEqual({});
    expect(catalogQuerySchema.safeParse({ touchOnly: 'maybe' }).success).toBe(false);
    expect(catalogQuerySchema.safeParse({ wing: 'unknown' }).success).toBe(false);
  });

  it('validates catalog, favorites, and credits responses', () => {
    const item = catalogItemSchema.parse({
      id: 'item-1',
      packId: 'pack-1',
      slug: 'block-maze',
      title: 'Block Maze',
      summary: 'A calm maze puzzle.',
      wing: 'play',
      itemType: 'game_html5',
      genre: 'puzzle',
      executionModel: 'client_static',
      inputModes: ['touch', 'mouse'],
      minAge: 6,
      maxAge: 12,
      ageTiers: [2, 3],
      accessLevelDefault: 'standard',
      tags: ['logic'],
      entryPath: 'games/block-maze/index.html',
      zimId: null,
      thumbnailPath: 'games/block-maze/thumb.png',
      licenseSpdx: 'MIT',
      isFavorite: true,
    });
    expect(
      catalogResponseSchema.parse({
        items: [item],
        total: 1,
        availableGenres: ['puzzle'],
        availableRuntimes: ['game_html5'],
      }).total,
    ).toBe(1);
    expect(favoritesResponseSchema.parse({ favoriteIds: ['item-1'] })).toEqual({
      favoriteIds: ['item-1'],
    });
    const entry = creditEntrySchema.parse({
      id: 'pack-1',
      slug: 'starter-pack',
      title: 'Starter Pack',
      kind: 'pack',
      wing: null,
      licenseSpdx: 'AGPL-3.0',
      license: 'GNU AGPL v3',
      attribution: 'Snap! Contributors',
      sourceUrl: 'https://example.org/snap',
    });
    expect(creditsResponseSchema.parse({ entries: [entry] }).entries).toHaveLength(1);
    expect(creditEntrySchema.safeParse({ ...entry, sourceUrl: 'javascript:alert(1)' }).success).toBe(false);
  });

  it('validates admin bulk content patches', () => {
    expect(
      adminContentBulkPatchSchema.parse({
        itemIds: ['item-1', 'item-2'],
        isEnabledGlobal: false,
        genre: 'arcade',
        inputModes: ['touch', 'keyboard'],
        minAge: 7,
        maxAge: 12,
        ageTiers: [2, 3],
        accessLevelDefault: 'standard',
      }).itemIds,
    ).toEqual(['item-1', 'item-2']);
    expect(adminContentBulkPatchSchema.safeParse({ itemIds: [] }).success).toBe(false);
    expect(adminContentBulkPatchSchema.safeParse({ itemIds: ['a', 'a'], genre: 'arcade' }).success).toBe(false);
    expect(adminContentBulkPatchSchema.safeParse({ itemIds: ['a'] }).success).toBe(false);
    expect(
      adminContentBulkPatchSchema.safeParse({ itemIds: ['a'], minAge: 12, maxAge: 8 }).success,
    ).toBe(false);
  });
});
