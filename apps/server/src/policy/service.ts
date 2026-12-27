import type { AccessLevel, ChildProfile, OverrideDecision, Wing } from '@kidnet/shared';
import type { Database } from 'better-sqlite3';
import type { Clock } from '../clock.js';
import type { ProfileStore } from '../db/profiles.js';
import type { SystemConfig } from '../db/system-config.js';
import { localDateTime } from '../quota/local-time.js';
import { evaluatePolicy, type PolicyDecision } from './evaluate.js';

interface PolicyRow {
  id: string;
  wing: Wing;
  is_enabled_global: number;
  pack_enabled: number;
  min_age: number;
  max_age: number;
  age_tiers_json: string;
  access_level_default: AccessLevel;
  decision: OverrideDecision | null;
}

const SELECT_ITEMS = `
  SELECT i.id, i.wing, i.is_enabled_global, p.is_enabled AS pack_enabled, i.min_age, i.max_age,
         i.age_tiers_json, i.access_level_default, o.decision
  FROM content_items i
  JOIN content_packs p ON p.id = i.pack_id
  LEFT JOIN profile_content_overrides o ON o.content_id = i.id AND o.profile_id = ?`;

/** The policy engine over the database, for the catalog and for every gated request. */
export class PolicyService {
  readonly #one;
  readonly #all;

  constructor(
    db: Database,
    private readonly clock: Clock,
    private readonly profiles: ProfileStore,
    private readonly systemConfig: SystemConfig,
  ) {
    this.#one = db.prepare<[string, string], PolicyRow>(`${SELECT_ITEMS} WHERE i.id = ?`);
    this.#all = db.prepare<[string], PolicyRow>(SELECT_ITEMS);
  }

  /** An item that is not installed is `global_disabled`. An unknown child is a 404 error. */
  evaluate(profileId: string, contentId: string): PolicyDecision {
    const profile = this.profiles.require(profileId);
    const row = this.#one.get(profileId, contentId);
    if (!row) return { allowed: false, reason: 'global_disabled' };
    return this.#decide(profile, this.#ageOf(profile), row);
  }

  /** Decisions for every installed item, by content id. */
  evaluateAll(profileId: string): Map<string, PolicyDecision> {
    const profile = this.profiles.require(profileId);
    const age = this.#ageOf(profile);
    return new Map(this.#all.all(profileId).map((row) => [row.id, this.#decide(profile, age, row)]));
  }

  #ageOf(profile: ChildProfile): number | null {
    if (profile.birthYear === null) return null;
    const { date } = localDateTime(this.clock.now(), this.systemConfig.get('timezone'));
    return Number(date.slice(0, 4)) - profile.birthYear;
  }

  #decide(profile: ChildProfile, age: number | null, row: PolicyRow): PolicyDecision {
    return evaluatePolicy({
      profile: { ...profile, age },
      item: {
        wing: row.wing,
        isEnabledGlobal: row.is_enabled_global === 1,
        minAge: row.min_age,
        maxAge: row.max_age,
        ageTiers: JSON.parse(row.age_tiers_json),
        accessLevelDefault: row.access_level_default,
      },
      pack: { isEnabled: row.pack_enabled === 1 },
      override: row.decision,
    });
  }
}
