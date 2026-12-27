import { cpSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import BetterSqlite3 from 'better-sqlite3';
import { describe, expect, it } from 'vitest';
import { openDatabase } from '../src/db/index.js';
import { MIGRATIONS_DIR, migrate } from '../src/db/migrate.js';
import { addContent } from './content.js';
import { onCleanup, tempDir } from './helpers.js';

const META = `CREATE TABLE schema_migrations (
  version INTEGER PRIMARY KEY, name TEXT NOT NULL, checksum TEXT NOT NULL, applied_at TEXT NOT NULL);`;

function scratch(files: Record<string, string>) {
  const dir = tempDir();
  const write = (name: string, sql: string) => writeFileSync(join(dir, name), sql);
  for (const [name, sql] of Object.entries(files)) write(name, sql);
  const db = new BetterSqlite3(':memory:');
  onCleanup(() => db.close());
  return { db, dir, write };
}

describe('openDatabase', () => {
  it('enables WAL and foreign keys, creates every table, and reopens cleanly', () => {
    const path = join(tempDir(), 'nested', 'kidnet.db');
    const first = openDatabase(path);
    expect(first.schemaVersion).toBe(2);
    expect(first.db.pragma('journal_mode', { simple: true })).toBe('wal');
    expect(first.db.pragma('foreign_keys', { simple: true })).toBe(1);
    const tables = first.db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name").pluck();
    expect(tables.all()).toEqual([
      'arcade_scores', 'audit_log', 'caregivers', 'child_profiles', 'content_items', 'content_packs',
      'creations', 'devices', 'fridge_items', 'gazette_articles', 'profile_content_overrides',
      'profile_favorites', 'schema_migrations', 'sessions', 'system_config', 'usage_daily',
    ]);
    const rows = first.db.prepare('SELECT * FROM schema_migrations').all();
    first.db.close();

    const second = openDatabase(path);
    onCleanup(() => second.db.close());
    expect(second.schemaVersion).toBe(2);
    expect(second.db.prepare('SELECT * FROM schema_migrations').all()).toEqual(rows);
  });

  it('enforces foreign keys', () => {
    const { db } = openDatabase(join(tempDir(), 'kidnet.db'));
    onCleanup(() => db.close());
    db.exec('CREATE TABLE a (id INTEGER PRIMARY KEY); CREATE TABLE b (a_id INTEGER REFERENCES a(id));');
    expect(() => db.exec('INSERT INTO b VALUES (99)')).toThrow(/FOREIGN KEY/);
  });
});

describe('Phase 2 schema', () => {
  function seeded() {
    const { db } = openDatabase(join(tempDir(), 'kidnet.db'));
    onCleanup(() => db.close());
    db.exec(`
      INSERT INTO caregivers VALUES ('parent', 'Parent', 'hash', 'now', 'now');
      INSERT INTO child_profiles (id, name, avatar_key, age_tier, pin_hash, created_at, updated_at)
        VALUES ('kid', 'Ada', 'fox', 2, 'hash', 'now', 'now');
      INSERT INTO devices (id, mac_address, bound_profile_id, binding_mode, first_seen_at, last_seen_at)
        VALUES ('device', 'aa:bb:cc:dd:ee:ff', 'kid', 'auto_login', 'now', 'now');
      INSERT INTO sessions (id, token_hash, role, profile_id, device_id, created_at, last_active_at, expires_at)
        VALUES ('session', 'hash', 'child', 'kid', 'device', 'now', 'now', 'later');
      INSERT INTO usage_daily (profile_id, local_date, updated_at) VALUES ('kid', '2026-07-15', 'now');`);
    addContent(db, 'game');
    db.exec(`
      INSERT INTO profile_content_overrides VALUES ('kid', 'game', 'allow', NULL, 'now');
      INSERT INTO profile_favorites VALUES ('kid', 'game', 'now');
      INSERT INTO arcade_scores VALUES ('score', 'game', 'kid', 10, NULL, 'now');
      INSERT INTO creations (id, profile_id, studio_kind, title, data_path, created_at, updated_at)
        VALUES ('art', 'kid', 'paint', 'Art', 'art.json', 'now', 'now');
      INSERT INTO fridge_items (id, author_profile_id, kind, payload_json, pos_x, pos_y, updated_at)
        VALUES ('magnet', 'kid', 'note', '{}', 0, 0, 'now');
      INSERT INTO gazette_articles (id, issue_date, category, title, body_md, author_label, author_profile_id, created_at)
        VALUES ('news', '2026-07-15', 'riddle', 'T', 'B', 'Ada', 'kid', 'now');`);
    const count = (table: string) => db.prepare(`SELECT count(*) FROM ${table}`).pluck().get();
    return { db, count };
  }

  it('creates every documented index', () => {
    const { db } = seeded();
    const indexes = db.prepare("SELECT name FROM sqlite_master WHERE type = 'index' AND sql IS NOT NULL ORDER BY name");
    expect(indexes.pluck().all()).toEqual([
      'idx_arcade_scores_top', 'idx_audit_log_created', 'idx_content_wing_enabled', 'idx_content_wing_genre',
      'idx_creations_profile_kind', 'idx_devices_bound_profile', 'idx_gazette_status_date',
      'idx_profile_favorites_profile', 'idx_sessions_expires', 'idx_sessions_profile',
    ]);
  });

  it('seeds the baseline configuration', () => {
    const { db } = seeded();
    const rows = db.prepare<[], { key: string; value_json: string }>('SELECT key, value_json FROM system_config').all();
    expect(Object.fromEntries(rows.map((row) => [row.key, JSON.parse(row.value_json)]))).toEqual({
      setup_completed: false, unknown_device_policy: 'pin_only', timezone: 'UTC', idle_timeout_seconds: 300,
      ssid: '', maintenance_until: null, passcode_reset_required: false,
    });
  });

  it('upgrades a Phase 0 database without replacing its settings', () => {
    const dir = tempDir();
    cpSync(join(MIGRATIONS_DIR, '0001_phase0_meta.sql'), join(dir, '0001_phase0_meta.sql'));
    const db = new BetterSqlite3(':memory:');
    onCleanup(() => db.close());
    expect(migrate(db, dir)).toBe(1);
    db.exec(`INSERT INTO system_config VALUES ('timezone', '"Asia/Tokyo"', 'before')`);
    expect(migrate(db)).toBe(2);
    expect(db.prepare("SELECT value_json FROM system_config WHERE key = 'timezone'").pluck().get()).toBe('"Asia/Tokyo"');
  });

  it('cascades from a deleted profile, and keeps shared rows without their author', () => {
    const { db, count } = seeded();
    db.exec("DELETE FROM child_profiles WHERE id = 'kid'");
    for (const table of ['sessions', 'usage_daily', 'profile_content_overrides', 'profile_favorites', 'arcade_scores', 'creations']) {
      expect(count(table), table).toBe(0);
    }
    expect(db.prepare('SELECT bound_profile_id FROM devices').pluck().get()).toBeNull();
    expect(db.prepare('SELECT author_profile_id FROM fridge_items').pluck().get()).toBeNull();
    expect(db.prepare('SELECT author_profile_id FROM gazette_articles').pluck().get()).toBeNull();
  });

  it('cascades from a deleted pack, device and caregiver', () => {
    const { db, count } = seeded();
    db.exec("INSERT INTO sessions VALUES ('p', 'p', 'caregiver', NULL, 'parent', 'device', NULL, NULL, 0, 'now', 'now', 'later')");
    db.exec('DELETE FROM content_packs');
    for (const table of ['content_items', 'profile_content_overrides', 'profile_favorites', 'arcade_scores']) {
      expect(count(table), table).toBe(0);
    }
    db.exec('DELETE FROM devices');
    expect(db.prepare('SELECT DISTINCT device_id FROM sessions').pluck().all()).toEqual([null]);
    db.exec('DELETE FROM caregivers');
    expect(db.prepare('SELECT id FROM sessions').pluck().all()).toEqual(['session']);
  });

  it.each([
    'UPDATE child_profiles SET age_tier = 5',
    "UPDATE child_profiles SET access_level = 'all'",
    'UPDATE child_profiles SET daily_quota_weekday_m = -1',
    'UPDATE child_profiles SET is_paused = 2',
    "UPDATE devices SET binding_mode = 'open'",
    "UPDATE devices SET approval_status = 'maybe'",
    "UPDATE sessions SET role = 'admin'",
    "UPDATE sessions SET current_wing = 'shop'",
    "UPDATE content_packs SET source = 'internet'",
    "UPDATE content_items SET wing = 'shop'",
    "UPDATE content_items SET item_type = 'exe'",
    'UPDATE content_items SET min_age = 10, max_age = 9',
    'UPDATE content_items SET max_age = 19',
    "UPDATE profile_content_overrides SET decision = 'perhaps'",
    "UPDATE creations SET studio_kind = 'video'",
    "UPDATE fridge_items SET kind = 'virus'",
    "UPDATE gazette_articles SET status = 'lost'",
    "INSERT INTO audit_log (actor_role, action, created_at) VALUES ('robot', 'x', 'now')",
  ])('CHECK rejects: %s', (sql) => {
    expect(() => seeded().db.exec(sql)).toThrow(/CHECK/);
  });
});

describe('migrate', () => {
  it('applies files in order, then only new ones', () => {
    const { db, dir, write } = scratch({
      '0002_second.sql': 'ALTER TABLE t ADD COLUMN b;',
      '0001_first.sql': `${META} CREATE TABLE t (a);`,
    });
    expect(migrate(db, dir)).toBe(2);
    write('0003_third.sql', 'ALTER TABLE t ADD COLUMN c;');
    expect(migrate(db, dir)).toBe(3);
    expect(db.prepare('SELECT version FROM schema_migrations').pluck().all()).toEqual([1, 2, 3]);
  });

  it('rolls back a failing migration completely', () => {
    const { db, dir } = scratch({ '0001_a.sql': META, '0002_b.sql': 'CREATE TABLE t (a); BROKEN;' });
    expect(() => migrate(db, dir)).toThrow();
    expect(db.prepare("SELECT 1 FROM sqlite_master WHERE name = 't'").get()).toBeUndefined();
    expect(db.prepare('SELECT count(*) FROM schema_migrations').pluck().get()).toBe(1);
  });

  it('ignores line-ending changes but rejects edited migrations', () => {
    const { db, dir, write } = scratch({ '0001_a.sql': `${META}\nCREATE TABLE t (a);\n` });
    migrate(db, dir);
    write('0001_a.sql', `${META}\nCREATE TABLE t (a);\n`.replaceAll('\n', '\r\n'));
    expect(migrate(db, dir)).toBe(1);
    write('0001_a.sql', `${META}\nCREATE TABLE t (z);\n`);
    expect(() => migrate(db, dir)).toThrow(/changed after it was applied/);
  });

  it('rejects numbering gaps and databases from a newer version', () => {
    const gap = scratch({ '0001_a.sql': META, '0003_c.sql': 'SELECT 1;' });
    expect(() => migrate(gap.db, gap.dir)).toThrow(/without gaps/);

    const newer = scratch({ '0001_a.sql': META });
    migrate(newer.db, newer.dir);
    newer.db.exec("INSERT INTO schema_migrations VALUES (2, 'x', 'x', 'x')");
    expect(() => migrate(newer.db, newer.dir)).toThrow(/does not know/);
  });
});
