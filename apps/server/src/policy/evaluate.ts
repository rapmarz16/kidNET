import {
  AGE_TIER_INFO,
  type AccessLevel,
  type AgeTier,
  type OverrideDecision,
  type PolicyReason,
  type Wing,
} from '@kidnet/shared';

export interface PolicyProfile {
  /** `null` when the parent chose a tier without a birth year. */
  age: number | null;
  ageTier: AgeTier;
  accessLevel: AccessLevel;
  enabledWings: readonly Wing[];
}

export interface PolicyItem {
  wing: Wing;
  isEnabledGlobal: boolean;
  minAge: number;
  maxAge: number;
  ageTiers: readonly AgeTier[];
  accessLevelDefault: AccessLevel;
}

export interface PolicyInput {
  profile: PolicyProfile;
  item: PolicyItem;
  pack: { isEnabled: boolean };
  override: OverrideDecision | null;
}

export interface PolicyDecision {
  allowed: boolean;
  reason: PolicyReason;
}

const allow = (reason: PolicyReason): PolicyDecision => ({ allowed: true, reason });
const deny = (reason: PolicyReason): PolicyDecision => ({ allowed: false, reason });

/**
 * Decides whether a child may open an item (docs/02 §2.3). The first matching rule wins. An
 * explicit allow beats age and access level, but not a wing the parent switched off.
 */
export function evaluatePolicy({ profile, item, pack, override }: PolicyInput): PolicyDecision {
  if (!item.isEnabledGlobal || !pack.isEnabled) return deny('global_disabled');
  if (override === 'block') return deny('child_blocked');
  if (!profile.enabledWings.includes(item.wing)) return deny('wing_disabled');
  if (override === 'allow') return allow('child_allowed');

  const matched = allow('access_level_match');
  switch (profile.accessLevel) {
    case 'guided':
      return item.accessLevelDefault === 'guided' && matchesAge(profile, item)
        ? matched
        : deny('not_in_guided');
    case 'standard':
      return item.accessLevelDefault !== 'expanded' && matchesAge(profile, item)
        ? matched
        : deny('age_gated');
    case 'expanded':
      return reachesMinAge(profile, item) ? matched : deny('age_gated');
  }
}

/** In the item's age range, or in one of its tiers, because parents can move a child up or down a tier. */
function matchesAge(profile: PolicyProfile, item: PolicyItem): boolean {
  return (
    item.ageTiers.includes(profile.ageTier) || (reachesMinAge(profile, item) && youngest(profile) <= item.maxAge)
  );
}

function reachesMinAge(profile: PolicyProfile, item: PolicyItem): boolean {
  const oldest = profile.age ?? AGE_TIER_INFO[profile.ageTier].maxAge ?? Infinity;
  return item.ageTiers.includes(profile.ageTier) || oldest >= item.minAge;
}

function youngest(profile: PolicyProfile): number {
  return profile.age ?? AGE_TIER_INFO[profile.ageTier].minAge;
}
