import { createHash, createHmac, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import type { Database } from 'better-sqlite3';
import type { FastifyReply, FastifyRequest } from 'fastify';
import type { Clock } from '../clock.js';
import type { QuotaTracker } from '../quota/tracker.js';

export const SESSION_COOKIE = 'kidnet_session';
export const PARENT_IDLE_MS = 15 * 60_000;
export const CHILD_SESSION_MS = 12 * 60 * 60_000;

// No `Secure`: v1 serves plain HTTP on an air-gapped network (docs/03 §5.3).
const COOKIE_FLAGS = 'Path=/; HttpOnly; SameSite=Lax';

export type Principal =
  | { role: 'child'; profileId: string }
  | { role: 'caregiver'; caregiverId: string };

export type AuthSession = Principal & { id: string; deviceId: string | null; expiresAt: string };

interface SessionRow {
  id: string;
  role: 'child' | 'caregiver';
  profile_id: string | null;
  caregiver_id: string | null;
  device_id: string | null;
  expires_at: string;
}

function toSession(row: SessionRow): AuthSession {
  const base = { id: row.id, deviceId: row.device_id, expiresAt: row.expires_at };
  return row.role === 'child'
    ? { ...base, role: 'child', profileId: row.profile_id! }
    : { ...base, role: 'caregiver', caregiverId: row.caregiver_id! };
}

/** Signed cookie sessions. The database only ever sees a hash of the token. */
export class SessionStore {
  readonly #revokeListeners = new Set<(sessionId: string) => void>();
  readonly #byToken;
  readonly #expired;
  readonly #slide;
  #clockChanging = false;

  constructor(
    private readonly db: Database,
    private readonly clock: Clock,
    private readonly secret: Buffer,
    private readonly tracker: QuotaTracker,
  ) {
    this.#byToken = db.prepare<[string, string], SessionRow>(
      'SELECT * FROM sessions WHERE token_hash = ? AND expires_at > ?',
    );
    this.#expired = db.prepare<[string], SessionRow>('SELECT * FROM sessions WHERE expires_at <= ?');
    this.#slide = db.prepare('UPDATE sessions SET last_active_at = ?, expires_at = ? WHERE id = ?');
  }

  onRevoke(listener: (sessionId: string) => void): () => void {
    this.#revokeListeners.add(listener);
    return () => this.#revokeListeners.delete(listener);
  }

  /** Signs the browser in, ending whichever session it had before. */
  signIn(
    request: FastifyRequest,
    reply: FastifyReply,
    principal: Principal,
    deviceId: string | null,
  ): AuthSession {
    const previous = this.authenticate(request);
    if (previous) this.revoke(previous);

    const token = randomBytes(32).toString('base64url');
    const now = this.clock.now();
    const isChild = principal.role === 'child';
    const session: AuthSession = {
      ...principal,
      id: randomUUID(),
      deviceId,
      expiresAt: iso(now + (isChild ? CHILD_SESSION_MS : PARENT_IDLE_MS)),
    };
    this.db
      .prepare(
        `INSERT INTO sessions (id, token_hash, role, profile_id, caregiver_id, device_id,
           created_at, last_active_at, expires_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        session.id,
        hashToken(token),
        session.role,
        session.role === 'child' ? session.profileId : null,
        session.role === 'caregiver' ? session.caregiverId : null,
        deviceId,
        iso(now),
        iso(now),
        session.expiresAt,
      );
    if (session.role === 'child') this.tracker.attach(session.id, session.profileId);

    // Caregiver cookies end with the browser; the server enforces the sliding idle limit.
    const maxAge = isChild ? `; Max-Age=${CHILD_SESSION_MS / 1000}` : '';
    reply.header('set-cookie', `${SESSION_COOKIE}=${token}.${this.#sign(token)}; ${COOKIE_FLAGS}${maxAge}`);
    return session;
  }

  /** The request's valid session. Reading it does not extend a caregiver's idle limit. */
  authenticate(request: FastifyRequest): AuthSession | null {
    const token = this.#readToken(request.headers.cookie);
    if (token === null) return null;
    const row = this.#byToken.get(hashToken(token), iso(this.clock.now()));
    return row ? toSession(row) : null;
  }

  /** Restarts a caregiver's 15 idle minutes. */
  slide(session: AuthSession): void {
    const now = this.clock.now();
    session.expiresAt = iso(now + PARENT_IDLE_MS);
    this.#slide.run(iso(now), session.expiresAt, session.id);
  }

  clearCookie(reply: FastifyReply): void {
    reply.header('set-cookie', `${SESSION_COOKIE}=; ${COOKIE_FLAGS}; Max-Age=0`);
  }

  revoke(session: Pick<AuthSession, 'id' | 'role'>): void {
    // Detaching first saves the last seconds of play while the session row still exists.
    if (session.role === 'child') this.tracker.detach(session.id);
    this.db.prepare('DELETE FROM sessions WHERE id = ?').run(session.id);
    for (const listener of this.#revokeListeners) listener(session.id);
  }

  revokeWhere(predicate: (session: AuthSession) => boolean): void {
    for (const session of this.list()) if (predicate(session)) this.revoke(session);
  }

  list(): AuthSession[] {
    return this.db.prepare<[], SessionRow>('SELECT * FROM sessions').all().map(toSession);
  }

  revokeExpired(): void {
    if (this.#clockChanging) return;
    for (const row of this.#expired.all(iso(this.clock.now()))) this.revoke(toSession(row));
  }

  /**
   * Runs a wall-clock correction and moves every session's times by the same amount. Otherwise a
   * Pi that wakes up years behind would sign out the parent who just fixed its clock.
   */
  async acrossClockChange(change: () => Promise<void>): Promise<void> {
    const wall = this.clock.now();
    const monotonic = this.clock.monotonicMs();
    this.#clockChanging = true;
    try {
      await change();
    } finally {
      const jump = this.clock.now() - wall - (this.clock.monotonicMs() - monotonic);
      const rows = this.db
        .prepare<[], { id: string; last_active_at: string; expires_at: string }>(
          'SELECT id, last_active_at, expires_at FROM sessions',
        )
        .all();
      this.db.transaction(() => {
        for (const row of rows) {
          this.#slide.run(
            iso(Date.parse(row.last_active_at) + jump),
            iso(Date.parse(row.expires_at) + jump),
            row.id,
          );
        }
      })();
      this.#clockChanging = false;
    }
  }

  #sign(token: string): string {
    return createHmac('sha256', this.secret).update(token).digest('base64url');
  }

  #readToken(header: string | undefined): string | null {
    const prefix = `${SESSION_COOKIE}=`;
    const value = header
      ?.split(';')
      .map((part) => part.trim())
      .find((part) => part.startsWith(prefix))
      ?.slice(prefix.length);
    const match = value === undefined ? null : /^([\w-]+)\.([\w-]+)$/.exec(value);
    if (!match) return null;
    const actual = Buffer.from(match[2]!);
    const expected = Buffer.from(this.#sign(match[1]!));
    return actual.length === expected.length && timingSafeEqual(actual, expected) ? match[1]! : null;
  }
}

function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

/** Always the same width and zone, so SQLite can compare times as text. */
function iso(epochMs: number): string {
  return new Date(epochMs).toISOString();
}
