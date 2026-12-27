import { randomUUID } from 'node:crypto';
import { AGE_TIER_INFO, type AgeTier } from '@kidnet/shared';
import type { Database } from 'better-sqlite3';
import { z } from 'zod';
import type { Clock } from '../clock.js';
import type { SystemConfig } from '../db/system-config.js';
import { ApiError } from '../errors.js';
import { localDateTime } from '../quota/local-time.js';
import { SEED_ARTICLES } from './seed-gazette.js';
import { cleanLine, cleanText } from './text.js';

export const GAZETTE_STATUSES = ['pending', 'published', 'archived'] as const;
export type GazetteStatus = (typeof GAZETTE_STATUSES)[number];
export type GazetteCategory = 'fun_fact' | 'trivia' | 'riddle' | 'featured_article' | 'kid_submission';

/** `issue_date` of articles that rotate forever instead of belonging to one day. */
const EVERGREEN = 'evergreen';
export const MAX_PENDING_PER_CHILD = 5;
const MAX_KID_ARTICLES = 12;
const DAY_MS = 24 * 60 * 60_000;

export const submissionSchema = z.object({
  title: z.string().max(400).transform(cleanLine).pipe(z.string().min(3).max(80)),
  body: z.string().max(8_000).transform(cleanText).pipe(z.string().min(10).max(2_000)),
});
export type Submission = z.output<typeof submissionSchema>;

export interface GazetteArticle {
  id: string;
  /** `YYYY-MM-DD`, or `evergreen`. */
  issueDate: string;
  category: GazetteCategory;
  title: string;
  /**
   * Trivia lists its choices as `- ` lines. Kids' articles are plain text and must not be read as
   * Markdown.
   */
  bodyMd: string;
  /** For trivia, the first line is exactly the right choice and the rest explains it. */
  answerMd: string | null;
  minAge: number;
  authorLabel: string;
  authorProfileId: string | null;
  status: GazetteStatus;
  createdAt: string;
}

export interface GazetteEdition {
  date: string;
  /** Goes up by one every day. */
  issueNumber: number;
  featured: GazetteArticle | null;
  funFact: GazetteArticle | null;
  trivia: GazetteArticle | null;
  riddle: GazetteArticle | null;
  /** Approved articles by the household's children, newest first. */
  kidArticles: GazetteArticle[];
  /** How many of this child's own articles are waiting for a grown-up. */
  pendingCount: number;
}

interface GazetteRow {
  id: string;
  issue_date: string;
  category: GazetteCategory;
  title: string;
  body_md: string;
  answer_md: string | null;
  min_age: number;
  author_label: string;
  author_profile_id: string | null;
  status: GazetteStatus;
  created_at: string;
}

function toArticle(row: GazetteRow): GazetteArticle {
  return {
    id: row.id,
    issueDate: row.issue_date,
    category: row.category,
    title: row.title,
    bodyMd: row.body_md,
    answerMd: row.answer_md,
    minAge: row.min_age,
    authorLabel: row.author_label,
    authorProfileId: row.author_profile_id,
    status: row.status,
    createdAt: row.created_at,
  };
}

/** The Daily Acorn: a rotating evergreen edition, plus children's articles that a parent approved. */
export class GazetteStore {
  readonly #statements;

  constructor(
    private readonly db: Database,
    private readonly clock: Clock,
    private readonly systemConfig: SystemConfig,
  ) {
    this.#statements = {
      isEmpty: db.prepare<[], number>('SELECT NOT EXISTS (SELECT 1 FROM gazette_articles)').pluck(),
      insert: db.prepare(
        `INSERT INTO gazette_articles (id, issue_date, category, title, body_md, answer_md, min_age,
           author_label, author_profile_id, status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ),
      evergreen: db.prepare<[string, number], GazetteRow>(
        `SELECT * FROM gazette_articles WHERE status = 'published' AND issue_date = '${EVERGREEN}'
         AND category = ? AND min_age <= ? ORDER BY id`,
      ),
      kids: db.prepare<[number, number], GazetteRow>(
        `SELECT * FROM gazette_articles WHERE status = 'published' AND category = 'kid_submission'
         AND min_age <= ? ORDER BY issue_date DESC, created_at DESC, id LIMIT ?`,
      ),
      pendingCount: db
        .prepare<[string], number>(
          "SELECT count(*) FROM gazette_articles WHERE status = 'pending' AND author_profile_id = ?",
        )
        .pluck(),
      list: db.prepare<{ status: GazetteStatus | null }, GazetteRow>(
        `SELECT * FROM gazette_articles WHERE @status IS NULL OR status = @status
         ORDER BY category = 'kid_submission' DESC, created_at DESC, id`,
      ),
      one: db.prepare<[string], GazetteRow>('SELECT * FROM gazette_articles WHERE id = ?'),
      setStatus: db.prepare('UPDATE gazette_articles SET status = ? WHERE id = ?'),
      remove: db.prepare('DELETE FROM gazette_articles WHERE id = ?'),
    };
  }

  /** Fills an empty paper with the bundled articles. Returns how many were added. */
  seed(): number {
    return this.db.transaction(() => {
      if (!this.#statements.isEmpty.get()) return 0;
      const now = this.#now();
      for (const { id, category, title, body, answer, minAge } of SEED_ARTICLES) {
        this.#statements.insert.run(
          id, EVERGREEN, category, title, body, answer ?? null, minAge, 'The Daily Acorn', null, 'published', now,
        );
      }
      return SEED_ARTICLES.length;
    })();
  }

  /** The same all day for everyone in an age tier, and different the next day. */
  edition(profileId: string, ageTier: AgeTier): GazetteEdition {
    const date = this.#today();
    const day = Date.parse(`${date}T00:00:00Z`) / DAY_MS;
    const oldest = AGE_TIER_INFO[ageTier].maxAge ?? 18;
    const pick = (category: GazetteCategory): GazetteArticle | null => {
      const rows = this.#statements.evergreen.all(category, oldest);
      const row = rows[day % rows.length];
      return row ? toArticle(row) : null;
    };
    return {
      date,
      issueNumber: day,
      featured: pick('featured_article'),
      funFact: pick('fun_fact'),
      trivia: pick('trivia'),
      riddle: pick('riddle'),
      kidArticles: this.#statements.kids.all(oldest, MAX_KID_ARTICLES).map(toArticle),
      pendingCount: this.#pendingCount(profileId),
    };
  }

  submit(author: { id: string; name: string }, { title, body }: Submission): GazetteArticle {
    return this.db.transaction(() => {
      if (this.#pendingCount(author.id) >= MAX_PENDING_PER_CHILD) {
        throw new ApiError(429, 'too_many_pending', 'Ask a grown-up to read your other stories first');
      }
      const id = randomUUID();
      this.#statements.insert.run(
        id, this.#today(), 'kid_submission', title, body, null, 4, author.name, author.id, 'pending', this.#now(),
      );
      return this.#require(id);
    })();
  }

  list(status?: GazetteStatus): GazetteArticle[] {
    return this.#statements.list.all({ status: status ?? null }).map(toArticle);
  }

  setStatus(id: string, status: GazetteStatus): GazetteArticle {
    this.#statements.setStatus.run(status, id);
    return this.#require(id);
  }

  remove(id: string): GazetteArticle {
    const article = this.#require(id);
    this.#statements.remove.run(id);
    return article;
  }

  #pendingCount(profileId: string): number {
    return this.#statements.pendingCount.get(profileId) as number;
  }

  #require(id: string): GazetteArticle {
    const row = this.#statements.one.get(id);
    if (!row) throw new ApiError(404, 'article_not_found', 'No such article');
    return toArticle(row);
  }

  #today(): string {
    return localDateTime(this.clock.now(), this.systemConfig.get('timezone')).date;
  }

  #now(): string {
    return new Date(this.clock.now()).toISOString();
  }
}
