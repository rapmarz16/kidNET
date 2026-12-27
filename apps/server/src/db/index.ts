import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import BetterSqlite3, { type Database } from 'better-sqlite3';
import { migrate } from './migrate.js';

export interface OpenedDatabase {
  db: Database;
  schemaVersion: number;
}

export function openDatabase(path: string): OpenedDatabase {
  mkdirSync(dirname(path), { recursive: true });
  const db = new BetterSqlite3(path);
  try {
    db.pragma('journal_mode = WAL');
    db.pragma('synchronous = NORMAL');
    db.pragma('foreign_keys = ON');
    return { db, schemaVersion: migrate(db) };
  } catch (error) {
    db.close();
    throw error;
  }
}

export function isWalMode(db: Database): boolean {
  return db.pragma('journal_mode', { simple: true }) === 'wal';
}
