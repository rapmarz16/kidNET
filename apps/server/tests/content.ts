import type { Database } from 'better-sqlite3';

/** Inserts a Play Wing item for every age, in a shared pack. */
export function addContent(db: Database, id: string, columns: Record<string, string | number> = {}): void {
  db.exec(`INSERT OR IGNORE INTO content_packs (id, slug, title, version, source, install_path, license, installed_at)
           VALUES ('pack', 'pack', 'Pack', '1.0.0', 'builtin', '/srv', 'MIT', 'now')`);
  const row = {
    id, pack_id: 'pack', slug: id, title: id, wing: 'play', item_type: 'game_html5',
    license_spdx: 'MIT', license: 'MIT', created_at: 'now', ...columns,
  };
  const names = Object.keys(row);
  db.prepare(`INSERT INTO content_items (${names.join(', ')}) VALUES (${names.map(() => '?').join(', ')})`)
    .run(...Object.values(row));
}
