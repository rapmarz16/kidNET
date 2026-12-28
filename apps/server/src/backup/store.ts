import type { AppContext } from '../context.js';
import { ApiError, describeZodError } from '../errors.js';
import { MAX_FRIDGE_ITEMS, clampPosition, cleanPayload } from '../explore/fridge-store.js';
import {
  BACKUP_SCHEMA_VERSION,
  backupDataSchema,
  backupEnvelopeSchema,
  checksumOf,
  type Backup,
  type BackupData,
} from './schema.js';

const COZY_MODE_KEY = 'cozy_mode_profiles';

export interface RestoreCounts {
  profiles: number;
  devices: number;
  overrides: number;
  favorites: number;
  fridgeItems: number;
  gazetteArticles: number;
}

type SqlValue = string | number | null;

/** Everything a household has set up or made that lives in the database. */
export function exportBackup(ctx: AppContext): Backup {
  const data = readData(ctx);
  return {
    schemaVersion: BACKUP_SCHEMA_VERSION,
    exportedAt: new Date(ctx.clock.now()).toISOString(),
    kidnetDbSchemaVersion: ctx.schemaVersion,
    checksumSha256: checksumOf(data),
    data,
  };
}

/** Column lists are written out, so a new column is never exported by accident. */
function readData({ db, systemConfig }: AppContext): BackupData {
  const rows = (sql: string) => db.prepare<[], Record<string, SqlValue>>(sql).all();
  const json = (value: SqlValue | undefined) => (typeof value === 'string' ? (JSON.parse(value) as unknown) : null);
  const flag = (value: SqlValue | undefined) => value === 1;

  const data = {
    systemConfig: {
      unknownDevicePolicy: systemConfig.get('unknown_device_policy'),
      timezone: systemConfig.get('timezone'),
      idleTimeoutSeconds: systemConfig.get('idle_timeout_seconds'),
      ssid: systemConfig.get('ssid'),
      cozyModeProfileIds:
        json(rows(`SELECT value_json FROM system_config WHERE key = '${COZY_MODE_KEY}'`)[0]?.value_json) ?? [],
    },
    profiles: rows(
      `SELECT id, name, avatar_key AS avatarKey, accent_color AS accentColor, birth_year AS birthYear,
         age_tier AS ageTier, access_level AS accessLevel, pin_hash AS pinHash,
         pin_hint_emoji AS pinHintEmoji, dyslexia_font AS dyslexiaFont,
         hide_timer_digits AS hideTimerDigits, chimes_enabled AS chimesEnabled,
         enabled_wings_json AS enabledWings, daily_quota_weekday_m AS dailyQuotaWeekdayMinutes,
         daily_quota_weekend_m AS dailyQuotaWeekendMinutes, wing_quotas_json AS wingQuotas,
         schedule_json AS schedule, is_paused AS isPaused, bedtime_override_until AS bedtimeOverrideUntil,
         is_archived AS isArchived, created_at AS createdAt, updated_at AS updatedAt
       FROM child_profiles ORDER BY created_at, rowid`,
    ).map((row) => ({
      ...row,
      dyslexiaFont: flag(row.dyslexiaFont),
      hideTimerDigits: flag(row.hideTimerDigits),
      chimesEnabled: flag(row.chimesEnabled),
      isPaused: flag(row.isPaused),
      isArchived: flag(row.isArchived),
      enabledWings: json(row.enabledWings),
      wingQuotas: json(row.wingQuotas),
      schedule: json(row.schedule),
    })),
    devices: rows(
      `SELECT id, mac_address AS macAddress, nickname, hostname_hint AS hostnameHint,
         bound_profile_id AS boundProfileId, binding_mode AS bindingMode,
         approval_status AS approvalStatus, first_seen_at AS firstSeenAt, last_seen_at AS lastSeenAt
       FROM devices ORDER BY first_seen_at, rowid`,
    ),
    contentOverrides: rows(
      `SELECT o.profile_id AS profileId, o.content_id AS contentId, c.slug AS contentSlug, o.decision,
         o.note, o.updated_at AS updatedAt
       FROM profile_content_overrides o JOIN content_items c ON c.id = o.content_id
       ORDER BY o.profile_id, c.slug`,
    ),
    favorites: rows(
      `SELECT f.profile_id AS profileId, f.content_id AS contentId, c.slug AS contentSlug,
         f.created_at AS createdAt
       FROM profile_favorites f JOIN content_items c ON c.id = f.content_id
       ORDER BY f.profile_id, c.slug`,
    ),
    fridgeItems: rows(
      `SELECT id, author_profile_id AS authorProfileId, kind, payload_json AS payload, pos_x AS posX,
         pos_y AS posY, rotation_deg AS rotationDeg, z_index AS zIndex, updated_at AS updatedAt
       FROM fridge_items ORDER BY z_index, rowid`,
    ).map((row) => ({ ...row, payload: json(row.payload) })),
    gazetteArticles: rows(
      `SELECT id, issue_date AS issueDate, category, title, body_md AS bodyMd, answer_md AS answerMd,
         min_age AS minAge, author_label AS authorLabel, author_profile_id AS authorProfileId, status,
         created_at AS createdAt
       FROM gazette_articles ORDER BY id`,
    ),
    arcadeScores: rows(
      `SELECT s.id, s.content_id AS contentId, c.slug AS contentSlug, s.profile_id AS profileId, s.score,
         s.meta_json AS meta, s.achieved_at AS achievedAt
       FROM arcade_scores s JOIN content_items c ON c.id = s.content_id
       ORDER BY s.achieved_at, s.id`,
    ).map((row) => ({ ...row, meta: json(row.meta) })),
  };
  return data as unknown as BackupData;
}

/** Checks a backup file completely. Nothing has been changed when this throws. */
export function parseBackup(body: unknown): BackupData {
  const envelope = backupEnvelopeSchema.safeParse(body);
  if (!envelope.success) {
    throw new ApiError(400, 'backup_invalid', 'This is not a KidNet backup file');
  }
  const { schemaVersion, checksumSha256, data } = envelope.data;
  if (schemaVersion !== BACKUP_SCHEMA_VERSION) {
    throw new ApiError(400, 'backup_unsupported', 'This backup was made by a different version of KidNet');
  }
  if (checksumOf(data) !== checksumSha256) {
    throw new ApiError(400, 'backup_checksum_mismatch', 'This backup file is damaged or was changed');
  }
  const parsed = backupDataSchema.safeParse(data);
  if (!parsed.success) {
    const problems = describeZodError(parsed.error).slice(0, 300);
    throw new ApiError(400, 'backup_invalid', `This backup has invalid contents: ${problems}`);
  }
  return {
    ...parsed.data,
    fridgeItems: parsed.data.fridgeItems.map((item) => ({
      ...item,
      ...clampPosition(item),
      // Pins also carry the title of their creation, which the cleaning would drop.
      payload: { ...(item.kind === 'creation_pin' && item.payload), ...cleanPayload(item.kind, item.payload) },
    })),
  };
}

/**
 * Brings back everything in the backup, in one transaction. Each child's rules become exactly those
 * in the backup. Children, devices and creative work added since then are kept. Every child is
 * signed out, while caregivers, their passcodes and their sessions are never touched.
 */
export function restoreBackup(ctx: AppContext, data: BackupData, afterwards: (counts: RestoreCounts) => void): RestoreCounts {
  const { db, sessions, tracker } = ctx;
  // First, because signing out saves the time played so far under the current rules.
  sessions.revokeWhere((session) => session.role === 'child');
  const ids = db.prepare<[], string>('SELECT id FROM child_profiles').pluck().all() as string[];
  for (const id of ids) tracker.forget(id);
  try {
    return db.transaction(() => {
      const counts = writeData(ctx, data);
      afterwards(counts);
      return counts;
    })();
  } finally {
    tracker.restore();
    tracker.tickAll(true);
  }
}

function writeData({ db, clock, systemConfig }: AppContext, data: BackupData): RestoreCounts {
  /** Table and column names always come from this file. */
  const upsert = (table: string, key: string, row: Record<string, SqlValue>) => {
    const names = Object.keys(row);
    const updates = names.filter((name) => name !== key && name !== 'id').map((name) => `${name} = excluded.${name}`);
    db.prepare(
      `INSERT INTO ${table} (${names.join(', ')}) VALUES (${names.map(() => '?').join(', ')})
       ON CONFLICT (${key}) DO UPDATE SET ${updates.join(', ')}`,
    ).run(...Object.values(row));
  };
  const idsOf = (table: string) =>
    new Set(db.prepare<[], string>(`SELECT id FROM ${table}`).pluck().all() as string[]);

  systemConfig.set('unknown_device_policy', data.systemConfig.unknownDevicePolicy);
  systemConfig.set('timezone', data.systemConfig.timezone);
  systemConfig.set('idle_timeout_seconds', data.systemConfig.idleTimeoutSeconds);
  systemConfig.set('ssid', data.systemConfig.ssid);
  upsert('system_config', 'key', {
    key: COZY_MODE_KEY,
    value_json: JSON.stringify(data.systemConfig.cozyModeProfileIds),
    updated_at: new Date(clock.now()).toISOString(),
  });

  for (const profile of data.profiles) {
    upsert('child_profiles', 'id', {
      id: profile.id,
      name: profile.name,
      avatar_key: profile.avatarKey,
      accent_color: profile.accentColor,
      birth_year: profile.birthYear,
      age_tier: profile.ageTier,
      access_level: profile.accessLevel,
      pin_hash: profile.pinHash,
      pin_hint_emoji: profile.pinHintEmoji,
      dyslexia_font: Number(profile.dyslexiaFont),
      hide_timer_digits: Number(profile.hideTimerDigits),
      chimes_enabled: Number(profile.chimesEnabled),
      enabled_wings_json: JSON.stringify(profile.enabledWings),
      daily_quota_weekday_m: profile.dailyQuotaWeekdayMinutes,
      daily_quota_weekend_m: profile.dailyQuotaWeekendMinutes,
      wing_quotas_json: JSON.stringify(profile.wingQuotas),
      schedule_json: JSON.stringify(profile.schedule),
      is_paused: Number(profile.isPaused),
      bedtime_override_until: profile.bedtimeOverrideUntil,
      is_archived: Number(profile.isArchived),
      created_at: profile.createdAt,
      updated_at: profile.updatedAt,
    });
  }
  const profileIds = idsOf('child_profiles');
  const profileOrNull = (id: string | null) => (id !== null && profileIds.has(id) ? id : null);
  const active = new Set(
    db.prepare<[], string>('SELECT id FROM child_profiles WHERE is_archived = 0').pluck().all() as string[],
  );

  let devices = 0;
  const deviceIds = idsOf('devices');
  const deviceByMac = db.prepare<[string], string>('SELECT id FROM devices WHERE mac_address = ?').pluck();
  for (const device of data.devices) {
    // A known device keeps its id, because the parent's own session may point at it.
    const known = deviceByMac.get(device.macAddress) as string | undefined;
    if (known === undefined && deviceIds.has(device.id)) continue; // Same id, other device: not ours.
    const bound = device.bindingMode !== 'none' && device.boundProfileId !== null && active.has(device.boundProfileId);
    upsert('devices', 'mac_address', {
      id: known ?? device.id,
      mac_address: device.macAddress,
      nickname: device.nickname,
      hostname_hint: device.hostnameHint,
      bound_profile_id: bound ? device.boundProfileId : null,
      binding_mode: bound ? device.bindingMode : 'none',
      approval_status: device.approvalStatus,
      first_seen_at: device.firstSeenAt,
      last_seen_at: device.lastSeenAt,
    });
    deviceIds.add(known ?? device.id);
    devices++;
  }

  const contentBySlug = db.prepare<[string], string>('SELECT id FROM content_items WHERE slug = ?').pluck();
  /** Rules and scores for packs that are not installed here have nothing to belong to. */
  const placed = <T extends { profileId: string; contentSlug: string }>(records: readonly T[]) =>
    records.flatMap((record) => {
      const contentId = contentBySlug.get(record.contentSlug) as string | undefined;
      return contentId === undefined || !profileIds.has(record.profileId) ? [] : [{ ...record, contentId }];
    });

  for (const { id } of data.profiles) {
    db.prepare('DELETE FROM profile_content_overrides WHERE profile_id = ?').run(id);
    db.prepare('DELETE FROM profile_favorites WHERE profile_id = ?').run(id);
  }
  const overrides = placed(data.contentOverrides);
  for (const { profileId, contentId, decision, note, updatedAt } of overrides) {
    db.prepare('INSERT OR REPLACE INTO profile_content_overrides VALUES (?, ?, ?, ?, ?)')
      .run(profileId, contentId, decision, note, updatedAt);
  }
  const favorites = placed(data.favorites);
  for (const { profileId, contentId, createdAt } of favorites) {
    db.prepare('INSERT OR REPLACE INTO profile_favorites VALUES (?, ?, ?)').run(profileId, contentId, createdAt);
  }

  const fridgeIds = idsOf('fridge_items');
  const creationIds = idsOf('creations');
  let fridgeItems = 0;
  for (const item of data.fridgeItems) {
    // Creations are files, which this backup does not hold.
    const creationId = item.kind === 'creation_pin' ? String(item.payload.creationId) : null;
    if (creationId !== null && !creationIds.has(creationId)) continue;
    if (!fridgeIds.has(item.id) && fridgeIds.size >= MAX_FRIDGE_ITEMS) continue;
    fridgeIds.add(item.id);
    upsert('fridge_items', 'id', {
      id: item.id,
      author_profile_id: profileOrNull(item.authorProfileId),
      kind: item.kind,
      payload_json: JSON.stringify(item.payload),
      pos_x: item.posX,
      pos_y: item.posY,
      rotation_deg: item.rotationDeg,
      z_index: item.zIndex,
      updated_at: item.updatedAt,
    });
    if (creationId !== null) db.prepare('UPDATE creations SET is_pinned_fridge = 1 WHERE id = ?').run(creationId);
    fridgeItems++;
  }

  for (const article of data.gazetteArticles) {
    upsert('gazette_articles', 'id', {
      id: article.id,
      issue_date: article.issueDate,
      category: article.category,
      title: article.title,
      body_md: article.bodyMd,
      answer_md: article.answerMd,
      min_age: article.minAge,
      author_label: article.authorLabel,
      author_profile_id: profileOrNull(article.authorProfileId),
      status: article.status,
      created_at: article.createdAt,
    });
  }

  for (const score of placed(data.arcadeScores)) {
    upsert('arcade_scores', 'id', {
      id: score.id,
      content_id: score.contentId,
      profile_id: score.profileId,
      score: score.score,
      meta_json: score.meta == null ? null : JSON.stringify(score.meta),
      achieved_at: score.achievedAt,
    });
  }

  return {
    profiles: data.profiles.length,
    devices,
    overrides: overrides.length,
    favorites: favorites.length,
    fridgeItems,
    gazetteArticles: data.gazetteArticles.length,
  };
}
