import { randomUUID } from 'node:crypto';
import {
  closeSync, createReadStream, fsyncSync, mkdirSync, openSync, readFileSync, renameSync, rmSync,
  statSync, writeFileSync, type ReadStream,
} from 'node:fs';
import { dirname, join } from 'node:path';
import { isSafeRelativePath, type StudioKind } from '@kidnet/shared';
import type { Database } from 'better-sqlite3';
import type { Clock } from '../clock.js';
import { ApiError } from '../errors.js';
import type { Thumbnail, ThumbnailFormat } from './thumbnail.js';

export const MAX_PROJECT_BYTES = 2 * 1024 * 1024;

/** `CreationSummary` of the content SDK, with what the galleries need as well. */
export interface CreationSummary {
  id: string;
  studioKind: StudioKind;
  title: string;
  thumbnailUrl: string | null;
  sizeBytes: number;
  isPinnedFridge: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface Creation extends CreationSummary {
  /** Studio-specific project JSON. */
  data: unknown;
}

export interface HouseholdCreation extends CreationSummary {
  child: { id: string; name: string; avatarKey: string; accentColor: string };
}

export interface CreationRow {
  id: string;
  profile_id: string;
  studio_kind: StudioKind;
  title: string;
  data_path: string;
  thumbnail_path: string | null;
  size_bytes: number;
  is_pinned_fridge: number;
  created_at: string;
  updated_at: string;
}

interface HouseholdRow extends CreationRow {
  child_name: string;
  child_avatar: string;
  child_color: string;
}

export interface NewCreation {
  studioKind: StudioKind;
  title: string;
  data: unknown;
  thumbnail?: Thumbnail | undefined;
}

export type CreationChanges = Partial<Omit<NewCreation, 'studioKind'>>;

export function toSummary(row: CreationRow): CreationSummary {
  return {
    id: row.id,
    studioKind: row.studio_kind,
    title: row.title,
    thumbnailUrl: row.thumbnail_path === null ? null : `/api/creations/${row.id}/thumbnail`,
    sizeBytes: row.size_bytes,
    isPinnedFridge: row.is_pinned_fridge === 1,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

const toHousehold = (row: HouseholdRow): HouseholdCreation => ({
  ...toSummary(row),
  child: {
    id: row.profile_id,
    name: row.child_name,
    avatarKey: row.child_avatar,
    accentColor: row.child_color,
  },
});

function encodeProject(data: unknown): Buffer {
  const json = Buffer.from(JSON.stringify(data));
  if (json.length > MAX_PROJECT_BYTES) {
    throw new ApiError(413, 'payload_too_large', 'This project is too big to save');
  }
  return json;
}

/** Live broadcast hooks for the Family Fridge when pinned creations change. */
export interface CreationFridgeSync {
  broadcastUpserted(ids: readonly string[]): void;
  broadcastDeleted(ids: readonly string[]): void;
}

/**
 * Pins of one creation. Keeps compatibility with both camelCase (`creationId`) and legacy
 * snake_case (`creation_id`) payloads, and tolerates malformed JSON rows.
 */
const PIN_OF_CREATION = `kind = 'creation_pin' AND CASE WHEN json_valid(payload_json) THEN
  COALESCE(json_extract(payload_json, '$.creationId'), json_extract(payload_json, '$.creation_id')) END = ?`;

/**
 * Saved studio projects: a row in `creations`, plus `<profileId>/<id>.json` and an optional
 * `.png` or `.svg` preview under the creations folder. File work is synchronous, so two saves of
 * the same project, or a save and a delete, can never interleave.
 */
export class CreationStore {
  readonly #statements;

  constructor(
    private readonly db: Database,
    private readonly clock: Clock,
    private readonly dir: string,
    private readonly fridge?: CreationFridgeSync,
  ) {
    const household = `SELECT c.*, p.name AS child_name, p.avatar_key AS child_avatar, p.accent_color AS child_color
       FROM creations c JOIN child_profiles p ON p.id = c.profile_id AND p.is_archived = 0`;
    this.#statements = {
      find: db.prepare<[string], CreationRow>('SELECT * FROM creations WHERE id = ?'),
      list: db.prepare<{ profileId: string; studioKind: string | null }, CreationRow>(
        `SELECT * FROM creations WHERE profile_id = @profileId AND (@studioKind IS NULL OR studio_kind = @studioKind)
         ORDER BY updated_at DESC, rowid DESC`,
      ),
      household: db.prepare<{ profileId: string | null; studioKind: string | null }, HouseholdRow>(
        `${household} WHERE (@profileId IS NULL OR c.profile_id = @profileId)
           AND (@studioKind IS NULL OR c.studio_kind = @studioKind)
         ORDER BY c.updated_at DESC, c.rowid DESC`,
      ),
      householdOne: db.prepare<[string], HouseholdRow>(`${household} WHERE c.id = ?`),
      insert: db.prepare(
        `INSERT INTO creations (id, profile_id, studio_kind, title, data_path, thumbnail_path, size_bytes,
           created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ),
      update: db.prepare(
        'UPDATE creations SET title = ?, thumbnail_path = ?, size_bytes = ?, updated_at = ? WHERE id = ?',
      ),
      remove: db.prepare('DELETE FROM creations WHERE id = ?'),
      setPinned: db.prepare('UPDATE creations SET is_pinned_fridge = ? WHERE id = ?'),
      findPins: db.prepare<[string], string>(`SELECT id FROM fridge_items WHERE ${PIN_OF_CREATION}`).pluck(),
      addPin: db.prepare(
        `INSERT INTO fridge_items (id, author_profile_id, kind, payload_json, pos_x, pos_y, rotation_deg,
           z_index, updated_at)
         VALUES (?, ?, 'creation_pin', ?, ?, ?, ?, (SELECT COALESCE(MAX(z_index), 0) + 1 FROM fridge_items), ?)`,
      ),
      renamePins: db.prepare(
        `UPDATE fridge_items SET payload_json = json_set(payload_json, '$.title', ?), updated_at = ? WHERE ${PIN_OF_CREATION}`,
      ),
      removePins: db.prepare(`DELETE FROM fridge_items WHERE ${PIN_OF_CREATION}`),
    };
  }

  list(profileId: string, studioKind?: StudioKind): CreationSummary[] {
    return this.#statements.list.all({ profileId, studioKind: studioKind ?? null }).map(toSummary);
  }

  find(id: string): CreationRow | null {
    return this.#statements.find.get(id) ?? null;
  }

  household(filter: { profileId?: string | undefined; studioKind?: StudioKind | undefined }): HouseholdCreation[] {
    return this.#statements.household
      .all({ profileId: filter.profileId ?? null, studioKind: filter.studioKind ?? null })
      .map(toHousehold);
  }

  findHousehold(id: string): HouseholdCreation | null {
    const row = this.#statements.householdOne.get(id);
    return row ? toHousehold(row) : null;
  }

  read(row: CreationRow): Creation {
    return { ...toSummary(row), data: JSON.parse(readFileSync(this.#file(row.data_path), 'utf8')) };
  }

  create(profileId: string, input: NewCreation): Creation {
    const id = randomUUID();
    const json = encodeProject(input.data);
    const dataPath = `${profileId}/${id}.json`;
    const thumbnailPath = input.thumbnail ? `${profileId}/${id}.${input.thumbnail.format}` : null;
    const now = this.#now();
    try {
      this.#write(dataPath, json);
      if (thumbnailPath) this.#write(thumbnailPath, input.thumbnail!.bytes);
      this.#statements.insert.run(
        id, profileId, input.studioKind, input.title, dataPath, thumbnailPath,
        json.length + (input.thumbnail?.bytes.length ?? 0), now, now,
      );
    } catch (error) {
      this.#discard([dataPath, thumbnailPath]);
      throw error;
    }
    return { ...toSummary(this.find(id)!), data: input.data };
  }

  update(row: CreationRow, changes: CreationChanges): Creation {
    const json = changes.data === undefined ? null : encodeProject(changes.data);
    const thumbnailPath = changes.thumbnail
      ? `${row.profile_id}/${row.id}.${changes.thumbnail.format}`
      : row.thumbnail_path;
    if (json) this.#write(row.data_path, json);
    if (changes.thumbnail) this.#write(thumbnailPath!, changes.thumbnail.bytes);
    const title = changes.title ?? row.title;
    const now = this.#now();
    const renamedPinIds = this.db.transaction(() => {
      const size = this.#size(row.data_path) + (thumbnailPath === null ? 0 : this.#size(thumbnailPath));
      this.#statements.update.run(title, thumbnailPath, size, now, row.id);
      if (title === row.title) return [] as string[];
      const ids = this.#statements.findPins.all(row.id) as string[];
      if (ids.length > 0) this.#statements.renamePins.run(title, now, row.id);
      return ids;
    })();
    if (row.thumbnail_path !== thumbnailPath) this.#discard([row.thumbnail_path]);
    if (renamedPinIds.length > 0) this.fridge?.broadcastUpserted(renamedPinIds);
    return this.read(this.find(row.id)!);
  }

  /** `afterwards` runs in the same transaction, so an audit entry can never disagree with the change. */
  remove(row: Pick<CreationRow, 'id' | 'data_path' | 'thumbnail_path'>, afterwards?: () => void): void {
    const removedPinIds = this.db.transaction(() => {
      const ids = this.#statements.findPins.all(row.id) as string[];
      if (ids.length > 0) this.#statements.removePins.run(row.id);
      this.#statements.remove.run(row.id);
      afterwards?.();
      return ids;
    })();
    this.#discard([row.data_path, row.thumbnail_path]);
    if (removedPinIds.length > 0) this.fridge?.broadcastDeleted(removedPinIds);
  }

  /** Pinning twice keeps the first pin where the family put it. */
  setPinned(row: CreationRow, isPinned: boolean): CreationSummary {
    const { upserted, deleted } = this.db.transaction(() => {
      this.#statements.setPinned.run(Number(isPinned), row.id);
      if (!isPinned) {
        const ids = this.#statements.findPins.all(row.id) as string[];
        if (ids.length > 0) this.#statements.removePins.run(row.id);
        return { upserted: [] as string[], deleted: ids };
      }
      if (this.#statements.findPins.get(row.id) !== undefined) {
        return { upserted: [] as string[], deleted: [] as string[] };
      }
      const pinId = randomUUID();
      const payload = { creationId: row.id, title: row.title, studioKind: row.studio_kind };
      const spread = (from: number, to: number) => Math.round(from + Math.random() * (to - from));
      // Centered within FRIDGE_BOARD (1000 x 640), matching fridge.js defaults.
      this.#statements.addPin.run(
        pinId, row.profile_id, JSON.stringify(payload),
        spread(250, 750), spread(160, 480), spread(-6, 6), this.#now(),
      );
      return { upserted: [pinId], deleted: [] as string[] };
    })();
    if (upserted.length > 0) this.fridge?.broadcastUpserted(upserted);
    if (deleted.length > 0) this.fridge?.broadcastDeleted(deleted);
    return toSummary(this.find(row.id)!);
  }

  openThumbnail(row: CreationRow): { stream: ReadStream; size: number; format: ThumbnailFormat } | null {
    if (row.thumbnail_path === null) return null;
    const file = this.#file(row.thumbnail_path);
    const size = statSync(file, { throwIfNoEntry: false })?.size;
    if (size === undefined) return null;
    return { stream: createReadStream(file), size, format: row.thumbnail_path.endsWith('.svg') ? 'svg' : 'png' };
  }

  #now(): string {
    return new Date(this.clock.now()).toISOString();
  }

  /** Paths only ever come from the database, but a damaged row must still not reach other files. */
  #file(path: string): string {
    if (!isSafeRelativePath(path)) throw new Error(`Unsafe creation path: ${path}`);
    return join(this.dir, path);
  }

  #size(path: string): number {
    return statSync(this.#file(path)).size;
  }

  /** The old version stays whole until the new one is safely on disk, even if the power goes out. */
  #write(path: string, bytes: Buffer): void {
    const file = this.#file(path);
    const partial = `${file}.tmp`;
    try {
      mkdirSync(dirname(file), { recursive: true });
      const handle = openSync(partial, 'w', 0o640);
      try {
        writeFileSync(handle, bytes);
        fsyncSync(handle);
      } finally {
        closeSync(handle);
      }
      renameSync(partial, file);
    } catch (error) {
      rmSync(partial, { force: true });
      if ((error as NodeJS.ErrnoException).code === 'ENOSPC') {
        throw new ApiError(507, 'storage_full', 'KidNet has run out of space. Ask a grown-up for help', { cause: error });
      }
      throw error;
    }
  }

  #discard(paths: ReadonlyArray<string | null>): void {
    for (const path of paths) if (path !== null) rmSync(this.#file(path), { force: true });
  }
}
