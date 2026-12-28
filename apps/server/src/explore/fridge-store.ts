import { randomUUID } from 'node:crypto';
import { idSchema, slugSchema, type FridgeItem } from '@kidnet/shared';
import type { Database } from 'better-sqlite3';
import { z } from 'zod';
import type { Clock } from '../clock.js';
import { ApiError } from '../errors.js';
import { cleanLine, cleanText } from './text.js';

export const MAX_FRIDGE_ITEMS = 200;
/** The fridge door in its own units. Every screen scales this to fit. */
export const FRIDGE_BOARD = { width: 1000, height: 640 } as const;
const MAX_ROTATION = 180;
const MAX_Z_INDEX = 1_000_000;
const MAX_PAYLOAD_BYTES = 2_048;

const FRIDGE_COLORS = ['red', 'orange', 'yellow', 'green', 'blue', 'purple', 'pink', 'white'] as const;

/** The longest text is measured after cleaning, so hidden characters cannot use up the room. */
const text = (clean: (value: string) => string, max: number) =>
  z.string().transform(clean).pipe(z.string().min(1).max(max));

/** What each kind may store. Anything else a client sends is dropped. */
const PAYLOAD_SCHEMAS = {
  magnet_word: z.object({
    text: text(cleanLine, 24),
    color: z.enum(FRIDGE_COLORS).default('white'),
  }),
  sticker: z.object({ stickerKey: slugSchema.max(40) }),
  note: z.object({
    text: text(cleanText, 240),
    color: z.enum(FRIDGE_COLORS).default('yellow'),
  }),
  creation_pin: z.object({ creationId: idSchema }),
} as const satisfies Record<FridgeItem['kind'], z.ZodType>;

export type FridgePosition = Pick<FridgeItem, 'posX' | 'posY' | 'rotationDeg' | 'zIndex'>;
export type NewFridgeItem = FridgePosition & Pick<FridgeItem, 'kind' | 'payload'>;

/** Who is changing the fridge. A caregiver has no `profileId`. */
export interface FridgeActor {
  profileId: string | null;
}

/** An item with what a screen needs to draw it. */
export interface FridgeView extends FridgeItem {
  authorName: string | null;
  /** Set for pinned creations only. */
  thumbnailUrl: string | null;
}

interface FridgeRow {
  id: string;
  author_profile_id: string | null;
  kind: FridgeItem['kind'];
  payload_json: string;
  pos_x: number;
  pos_y: number;
  rotation_deg: number;
  z_index: number;
  updated_at: string;
  author_name: string | null;
  creation_title: string | null;
  creation_studio_kind: string | null;
}

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
/** Tenths are finer than any screen can show, and keep messages short. */
const tenths = (value: number) => Math.round(value * 10) / 10;

export function clampPosition(position: FridgePosition): FridgePosition {
  return {
    posX: tenths(clamp(position.posX, 0, FRIDGE_BOARD.width)),
    posY: tenths(clamp(position.posY, 0, FRIDGE_BOARD.height)),
    rotationDeg: tenths(clamp(position.rotationDeg, -MAX_ROTATION, MAX_ROTATION)),
    zIndex: clamp(Math.trunc(position.zIndex), 0, MAX_Z_INDEX),
  };
}

export function cleanPayload(kind: FridgeItem['kind'], payload: Record<string, unknown>): Record<string, unknown> {
  if (Buffer.byteLength(JSON.stringify(payload)) > MAX_PAYLOAD_BYTES) {
    throw new ApiError(413, 'payload_too_large', 'That is too big for the fridge');
  }
  const parsed = PAYLOAD_SCHEMAS[kind].safeParse(payload);
  if (!parsed.success) throw new ApiError(400, 'invalid_payload', 'That cannot go on the fridge');
  return parsed.data;
}

function toView(row: FridgeRow): FridgeView {
  const payload = JSON.parse(row.payload_json) as Record<string, unknown>;
  const isPin = row.kind === 'creation_pin';
  const creationId =
    typeof payload.creationId === 'string'
      ? payload.creationId
      : typeof payload.creation_id === 'string'
        ? payload.creation_id
        : '';
  const studioKind =
    row.creation_studio_kind ??
    (typeof payload.studioKind === 'string'
      ? payload.studioKind
      : typeof payload.studio_kind === 'string'
        ? payload.studio_kind
        : undefined);
  return {
    id: row.id,
    authorProfileId: row.author_profile_id,
    kind: row.kind,
    payload: isPin
      ? {
          creationId,
          title: row.creation_title ?? (typeof payload.title === 'string' ? payload.title : null),
          ...(studioKind !== undefined && { studioKind }),
        }
      : payload,
    posX: row.pos_x,
    posY: row.pos_y,
    rotationDeg: row.rotation_deg,
    zIndex: row.z_index,
    updatedAt: row.updated_at,
    authorName: row.author_name,
    thumbnailUrl: isPin
      ? `/api/creations/${encodeURIComponent(creationId)}/thumbnail`
      : null,
  };
}

const CREATION_ID =
  "CASE WHEN json_valid(f.payload_json) THEN COALESCE(json_extract(f.payload_json, '$.creationId'), json_extract(f.payload_json, '$.creation_id')) END";
const SELECT = `
  SELECT f.*, p.name AS author_name, c.title AS creation_title, c.studio_kind AS creation_studio_kind
  FROM fridge_items f
  LEFT JOIN child_profiles p ON p.id = f.author_profile_id
  LEFT JOIN creations c ON f.kind = 'creation_pin' AND c.id = ${CREATION_ID}`;

interface PendingMove {
  posX: number;
  posY: number;
  rotationDeg: number;
  zIndex: number;
  updatedAt: string;
  view: FridgeView;
}

/** The shared fridge door. Everybody can move and take down everything; words belong to their author. */
export class FridgeStore {
  readonly #statements;
  readonly #pendingMoves = new Map<string, PendingMove>();

  constructor(
    private readonly db: Database,
    private readonly clock: Clock,
  ) {
    this.#statements = {
      all: db.prepare<[], FridgeRow>(`${SELECT} ORDER BY f.z_index, f.updated_at, f.rowid`),
      one: db.prepare<[string], FridgeRow>(`${SELECT} WHERE f.id = ?`),
      count: db.prepare<[], number>('SELECT count(*) FROM fridge_items').pluck(),
      insert: db.prepare(
        `INSERT INTO fridge_items (id, author_profile_id, kind, payload_json, pos_x, pos_y, rotation_deg,
           z_index, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ),
      move: db.prepare(
        `UPDATE fridge_items SET pos_x = ?, pos_y = ?, rotation_deg = ?, z_index = ?, updated_at = ?
         WHERE id = ?`,
      ),
      edit: db.prepare('UPDATE fridge_items SET payload_json = ?, updated_at = ? WHERE id = ?'),
      remove: db.prepare('DELETE FROM fridge_items WHERE id = ?'),
      /** A creation can be deleted in the Create Wing while it is still on the fridge. */
      purge: db.prepare(
        `DELETE FROM fridge_items AS f WHERE f.kind = 'creation_pin'
         AND ${CREATION_ID} IS NOT NULL
         AND ${CREATION_ID} NOT IN (SELECT id FROM creations)`,
      ),
      creationMeta: db.prepare<[string], { profile_id: string; title: string; studio_kind: string }>(
        'SELECT profile_id, title, studio_kind FROM creations WHERE id = ?',
      ),
      syncPinned: db.prepare(
        `UPDATE creations SET is_pinned_fridge = EXISTS (
           SELECT 1 FROM fridge_items f WHERE f.kind = 'creation_pin' AND ${CREATION_ID} = creations.id
         ) WHERE id = ?`,
      ),
    };
  }

  list(): FridgeView[] {
    this.flushPendingMoves();
    this.#statements.purge.run();
    return this.#statements.all.all().map(toView);
  }

  find(id: string): FridgeView | null {
    const pending = this.#pendingMoves.get(id);
    if (pending) return pending.view;
    const row = this.#statements.one.get(id);
    return row ? toView(row) : null;
  }

  add(actor: FridgeActor, item: NewFridgeItem): FridgeView {
    this.flushPendingMoves();
    let payload = cleanPayload(item.kind, item.payload);
    const position = clampPosition(item);
    const id = randomUUID();
    return this.db.transaction(() => {
      this.#statements.purge.run();
      if ((this.#statements.count.get() as number) >= MAX_FRIDGE_ITEMS) {
        throw new ApiError(409, 'fridge_full', 'The fridge is full. Take something down first');
      }
      if (item.kind === 'creation_pin') {
        const meta = this.#requireOwnCreation(actor, String(payload.creationId));
        payload = { creationId: String(payload.creationId), title: meta.title, studioKind: meta.studio_kind };
      }
      this.#statements.insert.run(
        id, actor.profileId, item.kind, JSON.stringify(payload), position.posX, position.posY,
        position.rotationDeg, position.zIndex, this.#now(),
      );
      this.#syncPinned(payload);
      return this.#require(id);
    })();
  }

  move(id: string, to: FridgePosition): FridgeView {
    this.#pendingMoves.delete(id);
    const { posX, posY, rotationDeg, zIndex } = clampPosition(to);
    this.#statements.move.run(posX, posY, rotationDeg, zIndex, this.#now(), id);
    return this.#require(id);
  }

  /**
   * Updates an item's position in memory for immediate live broadcast while coalescing rapid drag
   * writes into batched SQLite commits (reduces SD/eMMC flash wear).
   */
  moveDeferred(id: string, to: FridgePosition): FridgeView {
    const base = this.#pendingMoves.get(id)?.view ?? this.#require(id);
    const { posX, posY, rotationDeg, zIndex } = clampPosition(to);
    const updatedAt = this.#now();
    const view: FridgeView = { ...base, posX, posY, rotationDeg, zIndex, updatedAt };
    this.#pendingMoves.set(id, { posX, posY, rotationDeg, zIndex, updatedAt, view });
    return view;
  }

  /** Commits all coalesced drag moves in a single SQLite transaction. Returns how many items flushed. */
  flushPendingMoves(): number {
    if (this.#pendingMoves.size === 0) return 0;
    const batch = [...this.#pendingMoves.entries()];
    this.#pendingMoves.clear();
    this.db.transaction(() => {
      for (const [id, entry] of batch) {
        this.#statements.move.run(entry.posX, entry.posY, entry.rotationDeg, entry.zIndex, entry.updatedAt, id);
      }
    })();
    return batch.length;
  }

  /** Only the author or a caregiver, because the item keeps showing the author's name. */
  edit(actor: FridgeActor, id: string, payload: Record<string, unknown>): FridgeView {
    this.flushPendingMoves();
    const item = this.#require(id);
    if (actor.profileId !== null && item.authorProfileId !== actor.profileId) {
      throw new ApiError(403, 'not_yours', 'Only the person who made this can change it');
    }
    if (item.kind === 'creation_pin') {
      throw new ApiError(400, 'invalid_payload', 'Change this in the Create Wing');
    }
    this.#statements.edit.run(JSON.stringify(cleanPayload(item.kind, payload)), this.#now(), id);
    return this.#require(id);
  }

  remove(id: string): FridgeView {
    this.flushPendingMoves();
    return this.db.transaction(() => {
      const item = this.#require(id);
      this.#statements.remove.run(id);
      this.#syncPinned(item.payload);
      return item;
    })();
  }

  /** Takes everything down and returns the ids that were there. */
  clear(): string[] {
    this.flushPendingMoves();
    return this.db.transaction(() => this.list().map(({ id }) => this.remove(id).id))();
  }

  #require(id: string): FridgeView {
    const row = this.#statements.one.get(id);
    if (!row) throw new ApiError(404, 'fridge_item_not_found', 'That is not on the fridge any more');
    return toView(row);
  }

  #requireOwnCreation(
    actor: FridgeActor,
    creationId: string,
  ): { profile_id: string; title: string; studio_kind: string } {
    const meta = this.#statements.creationMeta.get(creationId);
    // The same answer either way, so nobody learns which creations a sibling has.
    if (meta === undefined || (actor.profileId !== null && meta.profile_id !== actor.profileId)) {
      throw new ApiError(404, 'creation_not_found', 'That masterpiece could not be found');
    }
    return meta;
  }

  #syncPinned(payload: Record<string, unknown>): void {
    const creationId = payload.creationId ?? payload.creation_id;
    if (typeof creationId === 'string') this.#statements.syncPinned.run(creationId);
  }

  #now(): string {
    return new Date(this.clock.now()).toISOString();
  }
}
