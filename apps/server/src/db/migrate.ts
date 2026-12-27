import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Database } from 'better-sqlite3';

export const MIGRATIONS_DIR = fileURLToPath(new URL('./migrations', import.meta.url));

interface Migration {
  version: number;
  name: string;
  sql: string;
  checksum: string;
}

interface AppliedRow {
  version: number;
  checksum: string;
}

function loadMigrations(dir: string): Migration[] {
  const migrations = readdirSync(dir)
    .filter((file) => file.endsWith('.sql'))
    .map((file): Migration => {
      const match = /^(\d{4})_([a-z0-9_]+)\.sql$/.exec(file);
      if (!match) throw new Error(`Invalid migration filename: ${file}`);
      // Normalised so a CRLF checkout on Windows matches an LF checkout on the Pi.
      const sql = readFileSync(join(dir, file), 'utf8').replaceAll('\r\n', '\n');
      return {
        version: Number(match[1]),
        name: file,
        sql,
        checksum: createHash('sha256').update(sql).digest('hex'),
      };
    })
    .sort((a, b) => a.version - b.version);

  migrations.forEach((migration, index) => {
    if (migration.version !== index + 1) {
      throw new Error(`Migrations must be numbered 0001, 0002, ... without gaps: ${migration.name}`);
    }
  });
  return migrations;
}

function readApplied(db: Database): AppliedRow[] {
  const exists = db
    .prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'schema_migrations'")
    .get();
  if (!exists) return [];
  return db
    .prepare<[], AppliedRow>('SELECT version, checksum FROM schema_migrations ORDER BY version')
    .all();
}

/** Applies pending migrations in order, each in its own transaction. Returns the schema version. */
export function migrate(db: Database, dir: string = MIGRATIONS_DIR): number {
  const migrations = loadMigrations(dir);
  const applied = readApplied(db);

  applied.forEach((row, index) => {
    const known = migrations[index];
    if (!known || known.version !== row.version) {
      throw new Error(`Database has migration ${row.version}, which this version of KidNet does not know`);
    }
    if (known.checksum !== row.checksum) {
      throw new Error(`Migration ${known.name} changed after it was applied`);
    }
  });

  for (const migration of migrations.slice(applied.length)) {
    db.transaction(() => {
      db.exec(migration.sql);
      db.prepare(
        'INSERT INTO schema_migrations (version, name, checksum, applied_at) VALUES (?, ?, ?, ?)',
      ).run(migration.version, migration.name, migration.checksum, new Date().toISOString());
    })();
  }
  return migrations.length;
}
