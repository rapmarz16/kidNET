/** Network and runtime defaults (docs/README.md "Key Network & Runtime Conventions"). */
export const NETWORK = {
  subnetCidr: '10.42.0.1/24',
  gatewayIp: '10.42.0.1',
  dhcpPoolStart: '10.42.0.50',
  dhcpPoolEnd: '10.42.0.200',
  domain: 'kid.net',
} as const;

export const PORTS = {
  nginx: 80,
  server: 3000,
  kiwix: 8081,
} as const;

export const PORTAL_URL = 'http://kid.net';
export const WELCOME_URL = 'http://kid.net/welcome';
export const CAPPORT_ACK_TTL_MS = 12 * 60 * 60 * 1000;

export const WINGS = ['explore', 'learn', 'play', 'create'] as const;
export type Wing = (typeof WINGS)[number];

export const AGE_TIERS = [1, 2, 3, 4] as const;
export type AgeTier = (typeof AGE_TIERS)[number];

export interface AgeTierInfo {
  label: string;
  /** Display form of the age range, e.g. `4–6`. */
  range: string;
  minAge: number;
  /** `null` means open-ended (13+). */
  maxAge: number | null;
}

export const AGE_TIER_INFO: Readonly<Record<AgeTier, AgeTierInfo>> = {
  1: { label: 'Little Explorer', range: '4–6', minAge: 4, maxAge: 6 },
  2: { label: 'Curious Reader', range: '7–9', minAge: 7, maxAge: 9 },
  3: { label: 'Independent Builder', range: '10–12', minAge: 10, maxAge: 12 },
  4: { label: 'Pre-Teen / Teen', range: '13+', minAge: 13, maxAge: null },
};

export const ACCESS_LEVELS = ['guided', 'standard', 'expanded'] as const;
export type AccessLevel = (typeof ACCESS_LEVELS)[number];

export const DEVICE_BINDING_MODES = ['none', 'auto_login', 'pin_locked'] as const;
export type DeviceBindingMode = (typeof DEVICE_BINDING_MODES)[number];

export const UNKNOWN_DEVICE_POLICIES = ['pin_only', 'approval_required'] as const;
export type UnknownDevicePolicy = (typeof UNKNOWN_DEVICE_POLICIES)[number];

export const ITEM_TYPES = [
  'html5_app',
  'game_html5',
  'scratch_sb3',
  'ruffle_swf',
  'sugarizer_app',
  'blockly_game',
  'wasm_puzzle',
  'tic80_cart',
  'wasm4_cart',
  'jclic_activity',
  'h5p_activity',
  'zim_archive',
  'story_book',
  'museum',
  'minisite',
  'atlas',
  'studio_app',
] as const;
export type ItemType = (typeof ITEM_TYPES)[number];

export const EXECUTION_MODELS = ['client_static', 'kiwix_proxy', 'ws_multiplayer'] as const;
export type ExecutionModel = (typeof EXECUTION_MODELS)[number];

export const INPUT_MODES = ['touch', 'mouse', 'keyboard'] as const;
export type InputMode = (typeof INPUT_MODES)[number];

export const STUDIO_KINDS = ['paint', 'pixel', 'flipbook', 'comic', 'beat_lab', 'story'] as const;
export type StudioKind = (typeof STUDIO_KINDS)[number];

/** Dev simulator clock speeds. */
export const CLOCK_MULTIPLIERS = [1, 10, 60] as const;
export type ClockMultiplier = (typeof CLOCK_MULTIPLIERS)[number];

/** Session wind-down milestones and statuses (kept in constants.ts so browser bundles stay Zod-free). */
export const WIND_DOWN_LEVELS = ['10m', '5m', '1m', 'grace_2m'] as const;
export type WindDownLevel = (typeof WIND_DOWN_LEVELS)[number];

export const SESSION_STATUSES = ['active', 'paused', 'locked_quota', 'locked_schedule'] as const;
export type SessionStatus = (typeof SESSION_STATUSES)[number];

/** Licenses the pack harvester accepts automatically (docs/04 §3.2). */
export const SPDX_ALLOWLIST = [
  'MIT',
  'Apache-2.0',
  'BSD-2-Clause',
  'BSD-3-Clause',
  'ISC',
  'CC0-1.0',
  'CC-BY-4.0',
  'CC-BY-SA-3.0',
  'CC-BY-SA-4.0',
  'EUPL-1.2',
  'GPL-2.0',
  'GPL-3.0',
  'AGPL-3.0',
] as const;
export type SpdxLicense = (typeof SPDX_ALLOWLIST)[number];

/** Marker for parent-supplied files, which are never redistributed (docs/04 §4.1). */
export const BYO_LICENSE = 'BYO-LOCAL';

/** Non-commercial licenses allowed only for personal-only non-redistributed builds (docs/04 §3.2). */
export const PERSONAL_NON_COMMERCIAL_LICENSES = ['CC-BY-NC-SA-4.0'] as const;
export type PersonalNonCommercialLicense = (typeof PERSONAL_NON_COMMERCIAL_LICENSES)[number];

export function isAllowedSpdx(id: string): id is SpdxLicense {
  return (SPDX_ALLOWLIST as readonly string[]).includes(id);
}

// --- Phase 2: identity, quotas and schedules -------------------------------

/** Schedule keys, in the order used by `schedule_json`. */
export const WEEKDAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'] as const;
export type Weekday = (typeof WEEKDAYS)[number];

export const DEVICE_APPROVAL_STATUSES = ['pending', 'approved', 'blocked'] as const;
export type DeviceApprovalStatus = (typeof DEVICE_APPROVAL_STATUSES)[number];

export const OVERRIDE_DECISIONS = ['allow', 'block'] as const;
export type OverrideDecision = (typeof OVERRIDE_DECISIONS)[number];

export const POLICY_REASONS = [
  'global_disabled',
  'child_blocked',
  'wing_disabled',
  'child_allowed',
  'access_level_match',
  'not_in_guided',
  'age_gated',
] as const;
export type PolicyReason = (typeof POLICY_REASONS)[number];

export const PARENT_PASSCODE_MIN_LENGTH = 6;
export const KID_PIN_LENGTH = 4;

export interface AgeTierDefaults {
  accessLevel: AccessLevel;
  enabledWings: readonly Wing[];
  weekdayMinutes: number;
  weekendMinutes: number;
}

/** Starting rules for a new child profile (docs/02 §2.1). Parents can change every one of them. */
export const AGE_TIER_DEFAULTS: Readonly<Record<AgeTier, AgeTierDefaults>> = {
  1: { accessLevel: 'guided', enabledWings: WINGS, weekdayMinutes: 30, weekendMinutes: 45 },
  2: { accessLevel: 'standard', enabledWings: WINGS, weekdayMinutes: 60, weekendMinutes: 90 },
  3: { accessLevel: 'standard', enabledWings: WINGS, weekdayMinutes: 90, weekendMinutes: 120 },
  4: { accessLevel: 'expanded', enabledWings: WINGS, weekdayMinutes: 120, weekendMinutes: 150 },
};

/** Tier for an age in years. Children under 4 use the youngest tier. */
export function ageTierForAge(age: number): AgeTier {
  if (age <= 6) return 1;
  if (age <= 9) return 2;
  return age <= 12 ? 3 : 4;
}
