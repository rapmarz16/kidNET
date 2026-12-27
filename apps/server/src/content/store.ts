import type {
  AccessLevel, AgeTier, CatalogItem, CatalogQuery, CatalogResponse, ExecutionModel, InputMode,
  ItemType, OverrideDecision, Wing,
} from '@kidnet/shared';
import type { Database } from 'better-sqlite3';
import type { Clock } from '../clock.js';
import type { PolicyService } from '../policy/service.js';

export interface ContentPack {
  id: string;
  slug: string;
  title: string;
  version: string;
  source: 'builtin' | 'usb' | 'maintenance';
  sizeBytes: number;
  license: string;
  attribution: string | null;
  isEnabled: boolean;
  installedAt: string;
}

/** An installed item with everything a caregiver may see. */
export interface ContentItem extends Omit<CatalogItem, 'isFavorite'> {
  packSlug: string;
  license: string;
  attribution: string | null;
  sourceUrl: string | null;
  isEnabledGlobal: boolean;
}

export type PackEntry = Pick<ContentItem, 'id' | 'wing' | 'entryPath' | 'thumbnailPath'>;

export interface ContentOverride {
  profileId: string;
  contentId: string;
  decision: OverrideDecision;
  note: string | null;
}

interface PackRow {
  id: string;
  slug: string;
  title: string;
  version: string;
  source: ContentPack['source'];
  size_bytes: number;
  license: string;
  attribution: string | null;
  is_enabled: number;
  installed_at: string;
}

interface ItemRow {
  id: string;
  pack_id: string;
  pack_slug: string;
  slug: string;
  title: string;
  summary: string | null;
  wing: Wing;
  item_type: ItemType;
  genre: string | null;
  execution_model: ExecutionModel;
  input_modes_json: string;
  min_age: number;
  max_age: number;
  age_tiers_json: string;
  access_level_default: AccessLevel;
  tags_json: string;
  entry_path: string | null;
  zim_id: string | null;
  thumbnail_path: string | null;
  license_spdx: string;
  license: string;
  attribution: string | null;
  source_url: string | null;
  is_enabled_global: number;
}

function toItem(row: ItemRow): ContentItem {
  return {
    id: row.id,
    packId: row.pack_id,
    packSlug: row.pack_slug,
    slug: row.slug,
    title: row.title,
    summary: row.summary,
    wing: row.wing,
    itemType: row.item_type,
    genre: row.genre,
    executionModel: row.execution_model,
    inputModes: JSON.parse(row.input_modes_json) as InputMode[],
    minAge: row.min_age,
    maxAge: row.max_age,
    ageTiers: JSON.parse(row.age_tiers_json) as AgeTier[],
    accessLevelDefault: row.access_level_default,
    tags: JSON.parse(row.tags_json) as string[],
    entryPath: row.entry_path,
    zimId: row.zim_id,
    thumbnailPath: row.thumbnail_path,
    licenseSpdx: row.license_spdx,
    license: row.license,
    attribution: row.attribution,
    sourceUrl: row.source_url,
    isEnabledGlobal: row.is_enabled_global === 1,
  };
}

function toCatalogItem(item: ContentItem, isFavorite: boolean): CatalogItem {
  return {
    id: item.id,
    packId: item.packId,
    slug: item.slug,
    title: item.title,
    summary: item.summary,
    wing: item.wing,
    itemType: item.itemType,
    genre: item.genre,
    executionModel: item.executionModel,
    inputModes: item.inputModes,
    minAge: item.minAge,
    maxAge: item.maxAge,
    ageTiers: item.ageTiers,
    accessLevelDefault: item.accessLevelDefault,
    tags: item.tags,
    entryPath: item.entryPath,
    zimId: item.zimId,
    thumbnailPath: item.thumbnailPath,
    licenseSpdx: item.licenseSpdx,
    isFavorite,
  };
}

/** Lower case without accents, so "cafe" finds "Café". */
const fold = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

/** True when every word of `query` appears somewhere in the item's text. */
export function matchesSearch(item: ContentItem, query: string): boolean {
  const text = fold([item.title, item.summary, item.genre, ...item.tags].join(' '));
  return fold(query).split(/\s+/).every((word) => text.includes(word));
}

const SELECT = `
  SELECT i.*, p.slug AS pack_slug FROM content_items i JOIN content_packs p ON p.id = i.pack_id`;
const ORDER = 'ORDER BY i.title COLLATE NOCASE, i.slug';

/** Reads the content registry. A child's view always goes through the policy engine. */
export class ContentStore {
  readonly #statements;

  constructor(
    db: Database,
    private readonly clock: Clock,
    private readonly policy: PolicyService,
  ) {
    this.#statements = {
      packs: db.prepare<[], PackRow>('SELECT * FROM content_packs ORDER BY title COLLATE NOCASE, slug'),
      items: db.prepare<[], ItemRow>(`${SELECT} ${ORDER}`),
      byId: db.prepare<[string], ItemRow>(`${SELECT} WHERE i.id = ?`),
      bySlug: db.prepare<[string], ItemRow>(`${SELECT} WHERE i.slug = ?`),
      packEntries: db.prepare<[string], PackEntry>(
        `SELECT id, wing, entry_path AS entryPath, thumbnail_path AS thumbnailPath
         FROM content_items WHERE pack_id = ?`,
      ),
      byZim: db.prepare<[string], ItemRow>(
        `${SELECT} WHERE i.item_type = 'zim_archive' AND i.zim_id = ? ${ORDER}`,
      ),
      overrides: db.prepare<[], { profile_id: string; content_id: string; decision: OverrideDecision; note: string | null }>(
        `SELECT o.* FROM profile_content_overrides o
         JOIN child_profiles c ON c.id = o.profile_id AND c.is_archived = 0`,
      ),
      favorites: db
        .prepare<[string], string>(
          'SELECT content_id FROM profile_favorites WHERE profile_id = ? ORDER BY created_at DESC, rowid DESC',
        )
        .pluck(),
      addFavorite: db.prepare('INSERT OR IGNORE INTO profile_favorites VALUES (?, ?, ?)'),
      removeFavorite: db.prepare('DELETE FROM profile_favorites WHERE profile_id = ? AND content_id = ?'),
    };
  }

  packs(): ContentPack[] {
    return this.#statements.packs.all().map((row) => ({
      id: row.id,
      slug: row.slug,
      title: row.title,
      version: row.version,
      source: row.source,
      sizeBytes: row.size_bytes,
      license: row.license,
      attribution: row.attribution,
      isEnabled: row.is_enabled === 1,
      installedAt: row.installed_at,
    }));
  }

  items(): ContentItem[] {
    return this.#statements.items.all().map(toItem);
  }

  find(id: string): ContentItem | null {
    const row = this.#statements.byId.get(id);
    return row ? toItem(row) : null;
  }

  findBySlug(slug: string): ContentItem | null {
    const row = this.#statements.bySlug.get(slug);
    return row ? toItem(row) : null;
  }

  /** Which files a pack's items start from. Runs for every file served, so it reads very little. */
  packEntries(packId: string): PackEntry[] {
    return this.#statements.packEntries.all(packId);
  }

  /** Items backed by one ZIM file. Nothing stops two packs from describing the same file. */
  forZim(zimId: string): ContentItem[] {
    return this.#statements.byZim.all(zimId).map(toItem);
  }

  overrides(): ContentOverride[] {
    return this.#statements.overrides.all().map((row) => ({
      profileId: row.profile_id,
      contentId: row.content_id,
      decision: row.decision,
      note: row.note,
    }));
  }

  // --- One child's view --------------------------------------------------------

  permitted(profileId: string): ContentItem[] {
    const decisions = this.policy.evaluateAll(profileId);
    return this.items().filter((item) => decisions.get(item.id)?.allowed);
  }

  catalog(profileId: string, query: CatalogQuery): CatalogResponse {
    const favorites = new Set(this.#statements.favorites.all(profileId) as string[]);
    const inWing = this.permitted(profileId).filter((item) => !query.wing || item.wing === query.wing);
    const items = inWing.filter(
      (item) =>
        (!query.genre || item.genre === query.genre) &&
        (!query.runtime || item.itemType === query.runtime) &&
        (!query.touchOnly || item.inputModes.includes('touch')) &&
        (!query.favorites || favorites.has(item.id)) &&
        (!query.q || matchesSearch(item, query.q)),
    );
    return {
      items: items.map((item) => toCatalogItem(item, favorites.has(item.id))),
      total: items.length,
      // From the whole wing, so choosing one filter chip does not make the others disappear.
      availableGenres: [...new Set(inWing.flatMap((item) => item.genre ?? []))].sort(),
      availableRuntimes: [...new Set(inWing.map((item) => item.itemType))].sort(),
    };
  }

  surprise(profileId: string): CatalogItem | null {
    const items = this.permitted(profileId);
    const item = items[Math.floor(Math.random() * items.length)];
    if (!item) return null;
    return toCatalogItem(item, (this.#statements.favorites.all(profileId) as string[]).includes(item.id));
  }

  /** Newest first, leaving out items the child may no longer open. */
  favoriteIds(profileId: string): string[] {
    const decisions = this.policy.evaluateAll(profileId);
    return (this.#statements.favorites.all(profileId) as string[]).filter((id) => decisions.get(id)?.allowed);
  }

  addFavorite(profileId: string, contentId: string): void {
    this.#statements.addFavorite.run(profileId, contentId, new Date(this.clock.now()).toISOString());
  }

  removeFavorite(profileId: string, contentId: string): void {
    this.#statements.removeFavorite.run(profileId, contentId);
  }
}
