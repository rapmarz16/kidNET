import { join } from 'node:path';
import { createProfileSchema, type CreateProfile, type Wing } from '@kidnet/shared';
import { openDatabase } from '../src/db/index.js';
import { ProfileStore } from '../src/db/profiles.js';
import { SystemConfig } from '../src/db/system-config.js';
import { QuotaTracker, type QuotaEvent } from '../src/quota/tracker.js';
import { VirtualClock } from '../src/sim/virtual-clock.js';
import { onCleanup, tempDir } from './helpers.js';

/** A frozen clock over a real database, so that only `advance()` moves time. */
export function services(startIso: string, timezone = 'UTC') {
  const { db } = openDatabase(join(tempDir(), 'kidnet.db'));
  onCleanup(() => db.close());
  const clock = new VirtualClock({ now: () => Date.parse(startIso), monotonicMs: () => 1000 });
  const systemConfig = new SystemConfig(db, clock);
  systemConfig.set('timezone', timezone);
  const profiles = new ProfileStore(db, clock);
  const newTracker = () => new QuotaTracker(db, clock, profiles, systemConfig);
  const addProfile = (fields: Partial<CreateProfile> = {}) =>
    profiles.create(
      createProfileSchema.parse({ name: 'Ada', avatarKey: 'fox', ageTier: 2, pin: '1234', ...fields }),
      'hash',
    ).id;
  return { db, clock, systemConfig, profiles, newTracker, addProfile };
}

/** One signed-in child whose tracker messages are collected. */
export function tracked(
  fields: Partial<CreateProfile> = {},
  { start = '2026-07-15T12:00:00.000Z', timezone = 'UTC' } = {},
) {
  const base = services(start, timezone);
  const { db, clock } = base;
  const tracker = base.newTracker();
  const id = base.addProfile(fields);
  const events: QuotaEvent[] = [];
  tracker.subscribe({ onChildEvents: (_id, batch) => events.push(...batch) });
  const addSession = (sessionId: string) => {
    const now = new Date(clock.now()).toISOString();
    db.prepare(
      `INSERT INTO sessions (id, token_hash, role, profile_id, created_at, last_active_at, expires_at)
       VALUES (?, ?, 'child', ?, ?, ?, ?)`,
    ).run(sessionId, sessionId, id, now, now, now);
    tracker.attach(sessionId, id);
  };
  addSession('s1');
  const go = (wing: Wing | null, active = true) =>
    tracker.heartbeat('s1', { wing, itemId: null, active });
  /** Plays for a while, touching the screen every minute, like a real child. */
  const play = (seconds: number) => {
    for (let left = seconds; left > 0; left -= 60) {
      clock.advance(Math.min(60, left));
      tracker.activity('s1');
    }
  };
  const ledger = (date: string) =>
    db.prepare('SELECT * FROM usage_daily WHERE profile_id = ? AND local_date = ?').get(id, date) as
      | Record<string, number>
      | undefined;
  const take = () => events.splice(0).filter((event) => event.type !== 'quota_tick');
  return { ...base, tracker, id, addSession, go, play, ledger, take, events };
}
