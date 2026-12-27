import type { AccessLevel, AgeTier, CreateProfile, OverrideDecision } from '@kidnet/shared';
import { describe, expect, it } from 'vitest';
import { evaluatePolicy, type PolicyInput } from '../src/policy/evaluate.js';
import { PolicyService } from '../src/policy/service.js';
import { addContent } from './content.js';
import { services } from './services.js';

interface Case {
  age?: number | null;
  tier?: AgeTier;
  level?: AccessLevel;
  wings?: PolicyInput['profile']['enabledWings'];
  item?: Partial<PolicyInput['item']>;
  packEnabled?: boolean;
  override?: OverrideDecision | null;
}

/** A nine-year-old and an item for ages 7 to 9, unless a case says otherwise. */
function decide({ age = 9, tier = 2, level = 'standard', wings = ['play'], item, packEnabled = true, override = null }: Case) {
  return evaluatePolicy({
    profile: { age, ageTier: tier, accessLevel: level, enabledWings: wings },
    item: {
      wing: 'play', isEnabledGlobal: true, minAge: 7, maxAge: 9, ageTiers: [2], accessLevelDefault: 'standard', ...item,
    },
    pack: { isEnabled: packEnabled },
    override,
  }).reason;
}

describe('evaluatePolicy precedence', () => {
  it.each<[string, Case, string]>([
    ['1 beats everything: item off', { item: { isEnabledGlobal: false }, override: 'allow' }, 'global_disabled'],
    ['1 beats everything: pack off', { packEnabled: false, override: 'allow' }, 'global_disabled'],
    ['1 beats a block', { packEnabled: false, override: 'block' }, 'global_disabled'],
    ['2 beats a disabled wing', { override: 'block', wings: [] }, 'child_blocked'],
    ['2 beats a match', { override: 'block' }, 'child_blocked'],
    ['3 beats an allow', { override: 'allow', wings: ['learn'] }, 'wing_disabled'],
    ['4 beats age and level', { override: 'allow', age: 4, tier: 1, level: 'guided', item: { accessLevelDefault: 'expanded' } }, 'child_allowed'],
    ['5 decides the rest', {}, 'access_level_match'],
  ])('%s', (_name, input, reason) => {
    expect(decide(input)).toBe(reason);
  });

  it('allows only child_allowed and access_level_match', () => {
    const base = { pack: { isEnabled: true }, override: null } as const;
    const item = { wing: 'play', isEnabledGlobal: true, minAge: 7, maxAge: 9, ageTiers: [2], accessLevelDefault: 'standard' } as const;
    const profile = { age: 8, ageTier: 2, accessLevel: 'standard', enabledWings: ['play'] } as const;
    expect(evaluatePolicy({ ...base, item, profile }).allowed).toBe(true);
    expect(evaluatePolicy({ ...base, item, profile, override: 'allow' }).allowed).toBe(true);
    expect(evaluatePolicy({ ...base, item, profile, override: 'block' }).allowed).toBe(false);
    expect(evaluatePolicy({ ...base, item, profile: { ...profile, enabledWings: [] } }).allowed).toBe(false);
  });
});

describe('access levels and ages', () => {
  const OK = 'access_level_match';
  it.each<[AccessLevel, AccessLevel, string]>([
    ['guided', 'guided', OK],
    ['guided', 'standard', 'not_in_guided'],
    ['guided', 'expanded', 'not_in_guided'],
    ['standard', 'guided', OK],
    ['standard', 'standard', OK],
    ['standard', 'expanded', 'age_gated'],
    ['expanded', 'guided', OK],
    ['expanded', 'standard', OK],
    ['expanded', 'expanded', OK],
  ])('a %s child and a %s item', (level, accessLevelDefault, reason) => {
    expect(decide({ level, item: { accessLevelDefault } })).toBe(reason);
  });

  // The item is for tier 3 only, so these depend on the 9-to-11 age range.
  const range = { minAge: 9, maxAge: 11, ageTiers: [3] as const };
  it.each<[AccessLevel, number | null, AgeTier, string]>([
    ['standard', 8, 2, 'age_gated'],
    ['standard', 9, 2, OK],
    ['standard', 11, 2, OK],
    ['standard', 12, 2, 'age_gated'],
    ['standard', 12, 3, OK], // the tier matches even though the age does not
    ['standard', null, 2, OK], // tier 2 is 7-9, which overlaps 9-11
    ['standard', null, 1, 'age_gated'],
    ['standard', null, 4, 'age_gated'],
    ['guided', 8, 2, 'not_in_guided'],
    ['expanded', 8, 2, 'age_gated'],
    ['expanded', 9, 2, OK],
    ['expanded', 16, 4, OK], // no upper limit
    ['expanded', null, 4, OK],
    ['expanded', null, 1, 'age_gated'],
  ])('%s, age %s, tier %i', (level, age, tier, reason) => {
    const accessLevelDefault = level === 'guided' ? 'guided' : 'standard';
    expect(decide({ level, age, tier, item: { ...range, accessLevelDefault } })).toBe(reason);
  });
});

describe('PolicyService', () => {
  function setup(fields: Partial<CreateProfile> = {}) {
    const base = services('2026-07-15T12:00:00Z');
    const policy = new PolicyService(base.db, base.clock, base.profiles, base.systemConfig);
    return { ...base, policy, id: base.addProfile(fields) };
  }

  it('reads the profile, item, pack and override', () => {
    const { db, policy, id, profiles } = setup();
    addContent(db, 'game');
    const reason = () => policy.evaluate(id, 'game').reason;
    expect(reason()).toBe('access_level_match');
    db.exec(`INSERT INTO profile_content_overrides VALUES ('${id}', 'game', 'block', NULL, 'now')`);
    expect(reason()).toBe('child_blocked');
    db.exec("UPDATE profile_content_overrides SET decision = 'allow'");
    expect(reason()).toBe('child_allowed');
    profiles.update(id, { enabledWings: ['learn'] });
    expect(reason()).toBe('wing_disabled');
    db.exec('UPDATE content_packs SET is_enabled = 0');
    expect(reason()).toBe('global_disabled');
    expect(policy.evaluate(id, 'missing')).toEqual({ allowed: false, reason: 'global_disabled' });
    expect(() => policy.evaluate('nobody', 'game')).toThrow(/No such child/);
  });

  it('works out age from the birth year and evaluates the whole catalog', () => {
    const { db, policy, id } = setup({ birthYear: 2017 }); // 9 in 2026
    addContent(db, 'nine', { min_age: 9, max_age: 9, age_tiers_json: '[3]' });
    addContent(db, 'ten', { min_age: 10, max_age: 12, age_tiers_json: '[3]' });
    expect([...policy.evaluateAll(id)].map(([item, { allowed }]) => [item, allowed])).toEqual([
      ['nine', true],
      ['ten', false],
    ]);
  });
});
