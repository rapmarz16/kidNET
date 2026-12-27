import { randomUUID } from 'node:crypto';
import {
  AGE_TIER_DEFAULTS,
  ageTierForAge,
  type AccessLevel,
  type AgeTier,
  type ChildProfile,
  type NewProfile,
  type ProfileChanges,
  type PublicProfile,
} from '@kidnet/shared';
import type { Database } from 'better-sqlite3';
import type { Clock } from '../clock.js';
import { ApiError } from '../errors.js';

interface ProfileRow {
  id: string;
  name: string;
  avatar_key: string;
  accent_color: string;
  birth_year: number | null;
  age_tier: AgeTier;
  access_level: AccessLevel;
  pin_hash: string;
  pin_hint_emoji: string | null;
  dyslexia_font: number;
  hide_timer_digits: number;
  chimes_enabled: number;
  enabled_wings_json: string;
  daily_quota_weekday_m: number;
  daily_quota_weekend_m: number;
  wing_quotas_json: string;
  schedule_json: string;
  is_paused: number;
  bedtime_override_until: string | null;
  is_archived: number;
  created_at: string;
  updated_at: string;
}

type SqlValue = string | number | null;

function toProfile(row: ProfileRow): ChildProfile {
  return {
    id: row.id,
    name: row.name,
    avatarKey: row.avatar_key,
    accentColor: row.accent_color,
    birthYear: row.birth_year,
    ageTier: row.age_tier,
    accessLevel: row.access_level,
    pinHintEmoji: row.pin_hint_emoji,
    dyslexiaFont: row.dyslexia_font === 1,
    hideTimerDigits: row.hide_timer_digits === 1,
    chimesEnabled: row.chimes_enabled === 1,
    enabledWings: JSON.parse(row.enabled_wings_json),
    dailyQuotaWeekdayMinutes: row.daily_quota_weekday_m,
    dailyQuotaWeekendMinutes: row.daily_quota_weekend_m,
    wingQuotas: JSON.parse(row.wing_quotas_json),
    schedule: JSON.parse(row.schedule_json),
    isPaused: row.is_paused === 1,
    bedtimeOverrideUntil: row.bedtime_override_until,
    isArchived: row.is_archived === 1,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

/** Database columns for the given fields. `pin` is left out, because it must be hashed first. */
function toColumns(fields: ProfileChanges): Record<string, SqlValue> {
  const flag = (value: boolean | undefined) => (value === undefined ? undefined : Number(value));
  const json = (value: unknown) => (value === undefined ? undefined : JSON.stringify(value));
  const columns: Record<string, SqlValue | undefined> = {
    name: fields.name,
    avatar_key: fields.avatarKey,
    accent_color: fields.accentColor,
    birth_year: fields.birthYear,
    age_tier: fields.ageTier,
    access_level: fields.accessLevel,
    pin_hint_emoji: fields.pinHintEmoji,
    dyslexia_font: flag(fields.dyslexiaFont),
    hide_timer_digits: flag(fields.hideTimerDigits),
    chimes_enabled: flag(fields.chimesEnabled),
    enabled_wings_json: json(fields.enabledWings),
    daily_quota_weekday_m: fields.dailyQuotaWeekdayMinutes,
    daily_quota_weekend_m: fields.dailyQuotaWeekendMinutes,
    wing_quotas_json: json(fields.wingQuotas),
    schedule_json: json(fields.schedule),
  };
  return Object.fromEntries(
    Object.entries(columns).filter((entry): entry is [string, SqlValue] => entry[1] !== undefined),
  );
}

export function toPublicProfile(profile: ChildProfile): PublicProfile {
  const { id, name, avatarKey, accentColor, ageTier, pinHintEmoji } = profile;
  return { id, name, avatarKey, accentColor, ageTier, pinHintEmoji };
}

/** Child profiles. Archived children are treated as missing everywhere. */
export class ProfileStore {
  readonly #byId;
  readonly #all;

  constructor(
    private readonly db: Database,
    private readonly clock: Clock,
  ) {
    this.#byId = db.prepare<[string], ProfileRow>(
      'SELECT * FROM child_profiles WHERE id = ? AND is_archived = 0',
    );
    this.#all = db.prepare<[], ProfileRow>(
      'SELECT * FROM child_profiles WHERE is_archived = 0 ORDER BY created_at, rowid',
    );
  }

  find(id: string): ChildProfile | null {
    const row = this.#byId.get(id);
    return row ? toProfile(row) : null;
  }

  require(id: string): ChildProfile {
    const profile = this.find(id);
    if (!profile) throw new ApiError(404, 'profile_not_found', 'No such child profile');
    return profile;
  }

  pinHash(id: string): string | null {
    return this.#byId.get(id)?.pin_hash ?? null;
  }

  list(): ChildProfile[] {
    return this.#all.all().map(toProfile);
  }

  create(input: NewProfile, pinHash: string): ChildProfile {
    const now = new Date(this.clock.now());
    const ageTier = input.ageTier ?? ageTierForAge(now.getUTCFullYear() - input.birthYear!);
    const defaults = AGE_TIER_DEFAULTS[ageTier];
    const id = randomUUID();
    const columns: Record<string, SqlValue> = {
      id,
      access_level: defaults.accessLevel,
      enabled_wings_json: JSON.stringify(defaults.enabledWings),
      daily_quota_weekday_m: defaults.weekdayMinutes,
      daily_quota_weekend_m: defaults.weekendMinutes,
      ...toColumns({ ...input, ageTier }),
      pin_hash: pinHash,
      created_at: now.toISOString(),
      updated_at: now.toISOString(),
    };
    const names = Object.keys(columns);
    this.db
      .prepare(
        `INSERT INTO child_profiles (${names.join(', ')}) VALUES (${names.map(() => '?').join(', ')})`,
      )
      .run(...Object.values(columns));
    return this.require(id);
  }

  update(id: string, changes: ProfileChanges, pinHash?: string): void {
    this.#set(id, { ...toColumns(changes), ...(pinHash !== undefined && { pin_hash: pinHash }) });
  }

  setPaused(id: string, paused: boolean): void {
    this.#set(id, { is_paused: Number(paused) });
  }

  setBedtimeOverride(id: string, untilIso: string | null): void {
    this.#set(id, { bedtime_override_until: untilIso });
  }

  /** Hides the child and frees their devices, keeping usage and creations. */
  archive(id: string): void {
    this.db.transaction(() => {
      this.#set(id, { is_archived: 1 });
      this.db
        .prepare("UPDATE devices SET bound_profile_id = NULL, binding_mode = 'none' WHERE bound_profile_id = ?")
        .run(id);
    })();
  }

  /** Column names always come from this file, never from a request. */
  #set(id: string, columns: Record<string, SqlValue>): void {
    const all = { ...columns, updated_at: new Date(this.clock.now()).toISOString() };
    const assignments = Object.keys(all).map((name) => `${name} = ?`);
    this.db
      .prepare(`UPDATE child_profiles SET ${assignments.join(', ')} WHERE id = ? AND is_archived = 0`)
      .run(...Object.values(all), id);
  }
}
