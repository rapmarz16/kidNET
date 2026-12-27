import { randomUUID } from 'node:crypto';
import type { Database } from 'better-sqlite3';
import type { Clock } from '../clock.js';

const TOP_LIMIT = 10;
/** Each child's best scores kept per game, so that the table cannot grow forever. */
const KEPT_PER_CHILD = 20;
/** `system_config` key: ids of the children who play without comparing scores. */
const COZY_MODE_KEY = 'cozy_mode_profiles';

export type ScoreMeta = Record<string, unknown>;

export interface PersonalBest {
  score: number;
  meta: ScoreMeta | null;
  achievedAt: string;
}

export interface LeaderboardEntry extends PersonalBest {
  /** Equal scores share a rank. */
  rank: number;
  profileId: string;
  name: string;
  avatarKey: string;
  accentColor: string;
}

export interface Leaderboard {
  slug: string;
  itemId: string;
  /** Each child's best, highest first. Always empty in Cozy Mode. */
  scores: LeaderboardEntry[];
  personalBest: PersonalBest | null;
  cozyMode: boolean;
}

interface ScoreRow {
  score: number;
  meta_json: string | null;
  achieved_at: string;
}

interface TopRow extends ScoreRow {
  rank: number;
  profile_id: string;
  name: string;
  avatar_key: string;
  accent_color: string;
}

const toBest = (row: ScoreRow): PersonalBest => ({
  score: row.score,
  meta: row.meta_json === null ? null : (JSON.parse(row.meta_json) as ScoreMeta),
  achievedAt: row.achieved_at,
});

/** Household-only high scores (`arcade_scores`) and each child's Cozy Mode switch. */
export class ScoreStore {
  readonly #statements;

  constructor(
    private readonly db: Database,
    private readonly clock: Clock,
  ) {
    this.#statements = {
      insert: db.prepare(
        `INSERT INTO arcade_scores (id, content_id, profile_id, score, meta_json, achieved_at)
         VALUES (?, ?, ?, ?, ?, ?)`,
      ),
      prune: db.prepare(
        `DELETE FROM arcade_scores WHERE content_id = ? AND profile_id = ? AND id NOT IN (
           SELECT id FROM arcade_scores WHERE content_id = ? AND profile_id = ?
           ORDER BY score DESC, achieved_at, rowid LIMIT ${KEPT_PER_CHILD})`,
      ),
      best: db.prepare<[string, string], ScoreRow>(
        `SELECT score, meta_json, achieved_at FROM arcade_scores WHERE content_id = ? AND profile_id = ?
         ORDER BY score DESC, achieved_at, rowid LIMIT 1`,
      ),
      top: db.prepare<[string], TopRow>(
        `SELECT RANK() OVER (ORDER BY s.score DESC) AS rank, s.profile_id, s.score, s.meta_json,
                s.achieved_at, p.name, p.avatar_key, p.accent_color
         FROM (SELECT *, ROW_NUMBER() OVER (
                 PARTITION BY profile_id ORDER BY score DESC, achieved_at, rowid) AS place
               FROM arcade_scores WHERE content_id = ?) s
         JOIN child_profiles p ON p.id = s.profile_id AND p.is_archived = 0
         WHERE s.place = 1
         ORDER BY s.score DESC, s.achieved_at LIMIT ${TOP_LIMIT}`,
      ),
      readConfig: db.prepare<[string], string>('SELECT value_json FROM system_config WHERE key = ?').pluck(),
      writeConfig: db.prepare(
        `INSERT INTO system_config (key, value_json, updated_at) VALUES (?, ?, ?)
         ON CONFLICT (key) DO UPDATE SET value_json = excluded.value_json, updated_at = excluded.updated_at`,
      ),
    };
  }

  submit(contentId: string, profileId: string, score: number, meta: ScoreMeta | null): void {
    this.db.transaction(() => {
      const metaJson = meta && JSON.stringify(meta);
      this.#statements.insert.run(randomUUID(), contentId, profileId, score, metaJson, this.#now());
      this.#statements.prune.run(contentId, profileId, contentId, profileId);
    })();
  }

  leaderboard(item: { id: string; slug: string }, profileId: string): Leaderboard {
    const cozyMode = this.isCozy(profileId);
    const best = this.#statements.best.get(item.id, profileId);
    return {
      slug: item.slug,
      itemId: item.id,
      scores: cozyMode
        ? []
        : this.#statements.top.all(item.id).map((row) => ({
            rank: row.rank,
            profileId: row.profile_id,
            name: row.name,
            avatarKey: row.avatar_key,
            accentColor: row.accent_color,
            ...toBest(row),
          })),
      personalBest: best ? toBest(best) : null,
      cozyMode,
    };
  }

  isCozy(profileId: string): boolean {
    return this.#cozyProfiles().includes(profileId);
  }

  setCozy(profileId: string, enabled: boolean): void {
    this.db.transaction(() => {
      const others = this.#cozyProfiles().filter((id) => id !== profileId);
      const next = enabled ? [...others, profileId] : others;
      this.#statements.writeConfig.run(COZY_MODE_KEY, JSON.stringify(next), this.#now());
    })();
  }

  #cozyProfiles(): string[] {
    const json = this.#statements.readConfig.get(COZY_MODE_KEY) as string | undefined;
    return json === undefined ? [] : (JSON.parse(json) as string[]);
  }

  #now(): string {
    return new Date(this.clock.now()).toISOString();
  }
}
