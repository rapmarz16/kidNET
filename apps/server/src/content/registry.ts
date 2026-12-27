import { createHash, randomUUID } from 'node:crypto';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';
import {
  createKidpackManifestSchema,
  type AdminContentBulkPatch,
  type KidpackManifest,
} from '@kidnet/shared';
import type { Database } from 'better-sqlite3';
import { ZodError } from 'zod';
import type { Clock } from '../clock.js';
import { ApiError, describeZodError } from '../errors.js';
import type { ContentPack } from './store.js';

const MANIFEST_FILE = 'manifest.json';
const CHECKSUMS_FILE = 'checksums.sha256';
const MAX_MANIFEST_BYTES = 4 * 1024 * 1024;
/** `system_config` key: which fields a parent has changed, by item slug. */
const CURATION_KEY = 'content_curation';

/**
 * Personal-use licenses pass here because pack-builder only builds such packs on request, and this
 * is the household they were built for.
 */
const manifestSchema = createKidpackManifestSchema({ allowPersonalNonCommercial: true });

export type ContentChanges = Omit<AdminContentBulkPatch, 'itemIds'>;
type SqlValue = string | number | null;

export interface LoadReport {
  loaded: string[];
  skipped: Array<{ folder: string; reason: string }>;
}

/** Columns that parents can edit. Everything else always follows the manifest. */
function curatedColumns(changes: ContentChanges): Record<string, SqlValue> {
  const columns: Record<string, SqlValue | undefined> = {
    is_enabled_global: changes.isEnabledGlobal === undefined ? undefined : Number(changes.isEnabledGlobal),
    genre: changes.genre,
    input_modes_json: changes.inputModes && JSON.stringify(changes.inputModes),
    min_age: changes.minAge,
    max_age: changes.maxAge,
    age_tiers_json: changes.ageTiers && JSON.stringify(changes.ageTiers),
    access_level_default: changes.accessLevelDefault,
  };
  return Object.fromEntries(
    Object.entries(columns).filter((entry): entry is [string, SqlValue] => entry[1] !== undefined),
  );
}

/** Writes installed packs and caregiver curation into `content_packs` and `content_items`. */
export class ContentRegistry {
  constructor(
    private readonly db: Database,
    private readonly clock: Clock,
    private readonly packsDir: string,
  ) {}

  /** Registers every pack folder. A broken pack is skipped, so it cannot stop the server starting. */
  loadAll(): LoadReport {
    const report: LoadReport = { loaded: [], skipped: [] };
    let folders: string[];
    try {
      folders = readdirSync(this.packsDir, { withFileTypes: true })
        // Dot folders are unfinished installs.
        .filter((entry) => entry.isDirectory() && !entry.name.startsWith('.'))
        .map((entry) => entry.name)
        .sort();
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return report;
      throw error;
    }
    for (const folder of folders) {
      try {
        this.registerPack(join(this.packsDir, folder));
        report.loaded.push(folder);
      } catch (error) {
        const reason = error instanceof ZodError ? describeZodError(error) : (error as Error).message;
        report.skipped.push({ folder, reason });
      }
    }
    return report;
  }

  /**
   * Adds or updates the pack in `<packsDir>/<slug>`. Running it again changes nothing. Item ids,
   * favorites, overrides and anything a parent has edited survive an update.
   */
  registerPack(dir: string, source: ContentPack['source'] = 'builtin'): string {
    const manifestPath = join(dir, MANIFEST_FILE);
    const manifestStats = statSync(manifestPath);
    if (!manifestStats.isFile() || manifestStats.size > MAX_MANIFEST_BYTES) {
      throw new Error(`${MANIFEST_FILE} is not a valid file or exceeds size limit`);
    }
    const manifestJson = readFileSync(manifestPath);
    const manifest = manifestSchema.parse(JSON.parse(manifestJson.toString('utf8'))) as KidpackManifest;
    const { pack, items } = manifest;
    if (resolve(dir) !== resolve(this.packsDir, pack.slug)) {
      throw new Error(`Pack "${pack.slug}" must be installed in a folder of that name, not "${basename(dir)}"`);
    }
    const now = new Date(this.clock.now()).toISOString();
    const checksum = createHash('sha256').update(readChecksums(dir) ?? manifestJson).digest('hex');

    return this.db.transaction(() => {
      const known = this.db
        .prepare<[string], { id: string; checksum_sha256: string | null; size_bytes: number }>(
          'SELECT id, checksum_sha256, size_bytes FROM content_packs WHERE slug = ?',
        )
        .get(pack.slug);
      const packId = known?.id ?? randomUUID();
      // Measuring means visiting every file, so only do it when the pack has changed.
      const sizeBytes = known?.checksum_sha256 === checksum ? known.size_bytes : folderSize(dir);
      this.db
        .prepare(
          `INSERT INTO content_packs (id, slug, title, version, source, install_path, size_bytes,
             checksum_sha256, license, attribution, installed_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT (id) DO UPDATE SET title = excluded.title, version = excluded.version,
             install_path = excluded.install_path, size_bytes = excluded.size_bytes,
             checksum_sha256 = excluded.checksum_sha256, license = excluded.license,
             attribution = excluded.attribution`,
        )
        .run(
          packId, pack.slug, pack.title, pack.version, source, resolve(dir), sizeBytes,
          checksum, pack.license, pack.attribution, now,
        );

      const curation = this.#curation();
      for (const item of items) {
        const owner = this.db
          .prepare<[string], { id: string; pack_id: string }>('SELECT id, pack_id FROM content_items WHERE slug = ?')
          .get(item.slug);
        if (owner && owner.pack_id !== packId) {
          throw new Error(`Item "${item.slug}" already belongs to another pack`);
        }
        const curated = curatedColumns({ ...item, genre: item.genre ?? null });
        const fixed: Record<string, SqlValue> = {
          title: item.title,
          summary: item.summary,
          wing: item.wing,
          item_type: item.type,
          execution_model: item.executionModel,
          tags_json: JSON.stringify(item.tags),
          entry_path: item.entryPath ?? null,
          zim_id: item.zimId ?? null,
          thumbnail_path: item.thumbnail ?? null,
          offline_verified: 1,
          license_spdx: item.licenseSpdx,
          license: item.license,
          attribution: item.attribution,
          source_url: item.sourceUrl ?? null,
        };
        if (owner) {
          for (const column of curation[item.slug] ?? []) delete curated[column];
          this.#update(owner.id, { ...fixed, ...curated });
        } else {
          const row = { id: randomUUID(), pack_id: packId, slug: item.slug, ...fixed, ...curated, created_at: now };
          const names = Object.keys(row);
          this.db
            .prepare(`INSERT INTO content_items (${names.join(', ')}) VALUES (${names.map(() => '?').join(', ')})`)
            .run(...Object.values(row));
        }
      }
      const slugs = JSON.stringify(items.map((item) => item.slug));
      this.db
        .prepare('DELETE FROM content_items WHERE pack_id = ? AND slug NOT IN (SELECT value FROM json_each(?))')
        .run(packId, slugs);
      return packId;
    })();
  }

  /**
   * Applies a caregiver's edits to all the items or to none of them. `afterwards` runs in the same
   * transaction, so the audit entry can never disagree with the change.
   */
  curate(itemIds: readonly string[], changes: ContentChanges, afterwards: () => void): void {
    const columns = curatedColumns(changes);
    this.db.transaction(() => {
      const curation = this.#curation();
      const find = this.db.prepare<[string], { slug: string; min_age: number; max_age: number }>(
        'SELECT slug, min_age, max_age FROM content_items WHERE id = ?',
      );
      for (const id of itemIds) {
        const item = find.get(id);
        if (!item) throw new ApiError(404, 'content_not_found', `No such content item: ${id}`);
        if ((changes.minAge ?? item.min_age) > (changes.maxAge ?? item.max_age)) {
          throw new ApiError(400, 'bad_request', `maxAge must be >= minAge for "${item.slug}"`);
        }
        this.#update(id, columns);
        const edited = new Set([...(curation[item.slug] ?? []), ...Object.keys(columns)]);
        // The two ages are only valid together, so an update must not replace just one of them.
        if (edited.has('min_age') || edited.has('max_age')) edited.add('min_age').add('max_age');
        curation[item.slug] = [...edited];
      }
      this.db
        .prepare(
          `INSERT INTO system_config (key, value_json, updated_at) VALUES (?, ?, ?)
           ON CONFLICT (key) DO UPDATE SET value_json = excluded.value_json, updated_at = excluded.updated_at`,
        )
        .run(CURATION_KEY, JSON.stringify(curation), new Date(this.clock.now()).toISOString());
      afterwards();
    })();
  }

  #curation(): Record<string, string[]> {
    const json = this.db
      .prepare<[string], string>('SELECT value_json FROM system_config WHERE key = ?')
      .pluck()
      .get(CURATION_KEY) as string | undefined;
    return json === undefined ? {} : (JSON.parse(json) as Record<string, string[]>);
  }

  /** Column names always come from this file, never from a request. */
  #update(id: string, columns: Record<string, SqlValue>): void {
    const assignments = Object.keys(columns).map((name) => `${name} = ?`);
    this.db
      .prepare(`UPDATE content_items SET ${assignments.join(', ')} WHERE id = ?`)
      .run(...Object.values(columns), id);
  }
}

function readChecksums(dir: string): Buffer | null {
  try {
    return readFileSync(join(dir, CHECKSUMS_FILE));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
    throw error;
  }
}

function folderSize(dir: string): number {
  return readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .reduce((sum, entry) => sum + statSync(join(entry.parentPath, entry.name)).size, 0);
}
