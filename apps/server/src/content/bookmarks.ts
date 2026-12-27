import type { Database } from 'better-sqlite3';
import type { Clock } from '../clock.js';
import type { Bookmark } from './stories.js';

/** Each child's place in each story, in one `system_config` row per child. */
export class BookmarkStore {
  readonly #select;
  readonly #upsert;

  constructor(
    db: Database,
    private readonly clock: Clock,
  ) {
    this.#select = db.prepare<[string], string>('SELECT value_json FROM system_config WHERE key = ?').pluck();
    this.#upsert = db.prepare(
      `INSERT INTO system_config (key, value_json, updated_at) VALUES (?, ?, ?)
       ON CONFLICT (key) DO UPDATE SET value_json = excluded.value_json, updated_at = excluded.updated_at`,
    );
  }

  get(profileId: string, slug: string): Bookmark | null {
    return this.#all(profileId)[slug] ?? null;
  }

  set(profileId: string, slug: string, place: Omit<Bookmark, 'updatedAt'>): Bookmark {
    const updatedAt = new Date(this.clock.now()).toISOString();
    const bookmark = { ...place, updatedAt };
    this.#upsert.run(key(profileId), JSON.stringify({ ...this.#all(profileId), [slug]: bookmark }), updatedAt);
    return bookmark;
  }

  #all(profileId: string): Record<string, Bookmark> {
    const json = this.#select.get(key(profileId)) as string | undefined;
    return json === undefined ? {} : (JSON.parse(json) as Record<string, Bookmark>);
  }
}

const key = (profileId: string) => `story_bookmarks:${profileId}`;
