import {
  WINGS,
  type ChildProfile,
  type LiveStatus,
  type SessionServerMessage,
  type SessionStatus,
  type WindDownLevel,
  type Wing,
} from '@kidnet/shared';
import type { Database } from 'better-sqlite3';
import type { Clock } from '../clock.js';
import type { ProfileStore } from '../db/profiles.js';
import type { SystemConfig } from '../db/system-config.js';
import { addDays, localDateTime, localToEpoch } from './local-time.js';
import { evaluateSchedule, type ScheduleEvaluation } from './schedule.js';

export const FLUSH_INTERVAL_MS = 30_000;
export const GRACE_MS = 2 * 60_000;
/** Longest gap between `quota_tick` messages while time is being used. */
const TICK_INTERVAL_MS = 10_000;

/** Tightest first. */
const MILESTONES: ReadonlyArray<readonly [WindDownLevel, number]> = [
  ['1m', 60_000],
  ['5m', 5 * 60_000],
  ['10m', 10 * 60_000],
];

export type QuotaEvent = Extract<
  SessionServerMessage,
  { type: 'quota_tick' | 'wind_down' | 'state_change' }
>;

export interface TrackerListener {
  /** Messages for every device where this child is signed in. */
  onChildEvents?(profileId: string, events: readonly QuotaEvent[]): void;
  /** Something visible on the Live Family Board changed. */
  onBoardChange?(): void;
}

export interface TrackedStatus extends LiveStatus {
  isSignedIn: boolean;
  currentWing: Wing | null;
  currentItemId: string | null;
  usedTodaySeconds: number;
  bonusMinutesToday: number;
}

interface LiveSession {
  id: string;
  wing: Wing | null;
  itemId: string | null;
  /** Monotonic time of the last interaction. */
  lastActiveAt: number;
}

interface UsageDay {
  date: string;
  usedMs: Record<Wing, number>;
  bonusMinutes: number;
}

interface TrackedChild {
  id: string;
  sessions: Map<string, LiveSession>;
  day: UsageDay;
  /** Monotonic time up to which usage has been counted. */
  settledAt: number;
  /** Monotonic time of the oldest usage not yet in SQLite, or `null` when all is saved. */
  unsavedSince: number | null;
  tickedAt: number;
  usedSinceTick: boolean;
  status: SessionStatus;
  windDown: WindDownLevel | null;
  isIdle: boolean;
  /** Time left in the Create Wing save grace, or `null` outside it. */
  graceMs: number | null;
  /** The child was creating with time left at the last check, so running out now earns a grace. */
  mayEarnGrace: boolean;
}

interface UsageRow {
  seconds_explore: number;
  seconds_learn: number;
  seconds_play: number;
  seconds_create: number;
  bonus_minutes: number;
}

/**
 * Counts each signed-in child's time and enforces quotas, schedules, pauses and wind-down.
 *
 * Elapsed time comes from the monotonic clock, so wall-clock corrections never grant or take away
 * minutes. The wall clock only decides which day and schedule window that time falls in. Time is
 * counted once per child, in the wing they used most recently, however many devices they use. Time
 * outside every wing, such as on the home screen, is free.
 */
export class QuotaTracker {
  readonly #children = new Map<string, TrackedChild>();
  readonly #sessionOwners = new Map<string, string>();
  readonly #listeners = new Set<TrackerListener>();
  readonly #statements;
  #boardChanged = false;

  constructor(
    db: Database,
    private readonly clock: Clock,
    private readonly profiles: ProfileStore,
    private readonly systemConfig: SystemConfig,
  ) {
    this.#statements = {
      loadDay: db.prepare<[string, string], UsageRow>(
        'SELECT * FROM usage_daily WHERE profile_id = ? AND local_date = ?',
      ),
      saveDay: db.prepare(
        `INSERT INTO usage_daily (profile_id, local_date, seconds_explore, seconds_learn, seconds_play,
           seconds_create, bonus_minutes, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT (profile_id, local_date) DO UPDATE SET
           seconds_explore = excluded.seconds_explore, seconds_learn = excluded.seconds_learn,
           seconds_play = excluded.seconds_play, seconds_create = excluded.seconds_create,
           bonus_minutes = excluded.bonus_minutes, updated_at = excluded.updated_at`,
      ),
      saveSession: db.prepare(
        `UPDATE sessions SET current_wing = ?, current_item_id = ?, is_idle = ?, last_active_at = ?
         WHERE id = ?`,
      ),
      restoreSessions: db.prepare<
        [],
        { id: string; profile_id: string; current_wing: Wing | null; current_item_id: string | null }
      >("SELECT id, profile_id, current_wing, current_item_id FROM sessions WHERE role = 'child'"),
    };
  }

  subscribe(listener: TrackerListener): () => void {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  }

  /** Picks up sessions that outlived a restart. They count as idle until the child does something. */
  restore(): void {
    for (const row of this.#statements.restoreSessions.all()) {
      this.#add(row.profile_id, {
        id: row.id,
        wing: row.current_wing,
        itemId: row.current_item_id,
        lastActiveAt: -Infinity,
      });
    }
  }

  /** Starts tracking a new sign-in, which counts as activity. */
  attach(sessionId: string, profileId: string): void {
    const lastActiveAt = this.clock.monotonicMs();
    this.#add(profileId, { id: sessionId, wing: null, itemId: null, lastActiveAt });
    this.#publishBoard();
  }

  /** Stops tracking a session and saves its time immediately. */
  detach(sessionId: string): void {
    const child = this.#childOf(sessionId);
    if (!child) return;
    this.#settle(child);
    this.#save(child);
    child.sessions.delete(sessionId);
    this.#sessionOwners.delete(sessionId);
    this.#settle(child);
    this.#boardChanged = true;
    this.#publishBoard();
  }

  heartbeat(sessionId: string, beat: { wing: Wing | null; itemId: string | null; active: boolean }): void {
    const child = this.#childOf(sessionId);
    if (!child) return;
    this.#settle(child);
    const session = child.sessions.get(sessionId)!;
    if (beat.active) session.lastActiveAt = this.clock.monotonicMs();
    if (session.wing !== beat.wing || session.itemId !== beat.itemId) {
      // Time so far belongs to the wing being left.
      if (session.wing !== beat.wing) this.#save(child);
      session.wing = beat.wing;
      session.itemId = beat.itemId;
      this.#saveSession(child, session);
      this.#boardChanged = true;
    }
    this.#settle(child);
    this.#publishBoard();
  }

  activity(sessionId: string): void {
    const child = this.#childOf(sessionId);
    if (!child) return;
    this.#settle(child);
    child.sessions.get(sessionId)!.lastActiveAt = this.clock.monotonicMs();
    this.#settle(child);
    this.#publishBoard();
  }

  /**
   * Applies a change to a child's rules. Time up to now is counted and saved under the old rules,
   * then the child's devices hear about the new state straight away.
   */
  change(profileId: string, mutate: () => void): void {
    const child = this.#child(profileId);
    this.#settle(child);
    this.#save(child);
    mutate();
    this.#settle(child, true);
    this.#boardChanged = true;
    this.#publishBoard();
  }

  /** Extra minutes for today's total. They are stored with the day, so they end at local midnight. */
  addBonus(profileId: string, minutes: number): void {
    const child = this.#child(profileId);
    this.change(profileId, () => {
      child.day.bonusMinutes += minutes;
      this.#writeDay(child);
    });
  }

  /** Forgets a child whose profile was archived. Their sessions must already be detached. */
  forget(profileId: string): void {
    this.#children.delete(profileId);
    this.#boardChanged = true;
    this.#publishBoard();
  }

  /** Counts time for every child. `announce` sends a `quota_tick` even if one is not due yet. */
  tickAll(announce = false): void {
    for (const child of this.#children.values()) this.#settle(child, announce);
    this.#publishBoard();
  }

  /** The child's state as of the last tick, without side effects on other children. */
  read(profileId: string): TrackedStatus {
    const child = this.#child(profileId);
    const profile = this.profiles.require(profileId);
    const now = this.clock.now();
    const schedule = this.#schedule(profile, now);
    const session = latestSession(child);
    const iso = (epochMs: number | null) => (epochMs === null ? null : new Date(epochMs).toISOString());
    return {
      status: child.status,
      remainingTotalSeconds: toSeconds(totalLeft(profile, child.day)),
      wingRemaining: wingSeconds(profile, child.day),
      scheduleState: {
        isOpen: schedule.isOpen,
        source: schedule.source,
        closesAt: iso(schedule.closesAt),
        nextOpenAt: iso(schedule.nextOpenAt),
      },
      isPaused: profile.isPaused,
      isIdle: child.isIdle,
      windDown: child.windDown,
      graceEndsAt: child.windDown === 'grace_2m' ? iso(now + child.graceMs!) : null,
      isSignedIn: child.sessions.size > 0,
      currentWing: session?.wing ?? null,
      currentItemId: session?.itemId ?? null,
      usedTodaySeconds: Math.floor(WINGS.reduce((sum, wing) => sum + child.day.usedMs[wing], 0) / 1000),
      bonusMinutesToday: child.day.bonusMinutes,
    };
  }

  /** Messages that bring a newly connected device up to date. */
  initialEvents(profileId: string): QuotaEvent[] {
    const { status, windDown, remainingTotalSeconds, wingRemaining } = this.read(profileId);
    return [
      { type: 'state_change', status },
      { type: 'quota_tick', remainingTotal: remainingTotalSeconds, wingRemaining },
      ...(windDown ? [{ type: 'wind_down' as const, level: windDown }] : []),
    ];
  }

  /** Counts and saves everything, for a clean shutdown. */
  close(): void {
    this.#listeners.clear();
    for (const child of this.#children.values()) {
      this.#settle(child);
      this.#save(child);
    }
  }

  // --- Tracking state --------------------------------------------------------

  #childOf(sessionId: string): TrackedChild | undefined {
    const profileId = this.#sessionOwners.get(sessionId);
    return profileId === undefined ? undefined : this.#children.get(profileId);
  }

  #child(profileId: string): TrackedChild {
    let child = this.#children.get(profileId);
    if (!child) {
      const profile = this.profiles.require(profileId);
      const now = this.clock.now();
      child = {
        id: profileId,
        sessions: new Map(),
        day: this.#loadDay(profileId, this.#today(now)),
        settledAt: this.clock.monotonicMs(),
        unsavedSince: null,
        tickedAt: this.clock.monotonicMs(),
        usedSinceTick: false,
        status: 'active',
        windDown: null,
        isIdle: false,
        graceMs: null,
        mayEarnGrace: false,
      };
      this.#children.set(profileId, child);
      this.#evaluate(child, profile, now, child.settledAt, []);
    }
    return child;
  }

  #add(profileId: string, session: LiveSession): void {
    const child = this.#child(profileId);
    this.#settle(child);
    child.sessions.set(session.id, session);
    this.#sessionOwners.set(session.id, profileId);
    this.#settle(child);
    this.#boardChanged = true;
  }

  // --- Accounting --------------------------------------------------------------

  /** Counts time since the last call, splitting it wherever a rule could change the outcome. */
  #settle(child: TrackedChild, announce = false): void {
    const profile = this.profiles.find(child.id);
    if (!profile) return;

    const end = this.clock.monotonicMs();
    let left = Math.max(0, end - child.settledAt);
    child.settledAt = end;
    let wall = this.clock.now() - left;
    const events: QuotaEvent[] = [];
    let schedule = this.#evaluate(child, profile, wall, end - left, events);

    while (left > 0) {
      const now = end - left;
      const active = activeSession(child, now, this.#idleMs());
      const wing = child.status === 'active' && child.graceMs === null ? (active?.wing ?? null) : null;
      const inGrace = child.graceMs !== null && !profile.isPaused;
      let step = left;
      // With nobody active and no grace running, nothing is counted, so the gap needs no splitting.
      if (active || inGrace) {
        const timezone = this.systemConfig.get('timezone');
        step = Math.min(step, localToEpoch(addDays(child.day.date, 1), 0, timezone) - wall);
        const boundary = schedule.closesAt ?? schedule.nextOpenAt;
        if (boundary !== null) step = Math.min(step, boundary - wall);
      }
      if (active) step = Math.min(step, active.lastActiveAt + this.#idleMs() - now);
      if (inGrace) step = Math.min(step, child.graceMs!);
      if (wing) step = Math.min(step, nextMilestone(timeLeft(profile, child.day, wing)));
      // Rounding must never stall the loop.
      step = Math.min(left, Math.max(step, 1));

      if (wing) {
        child.day.usedMs[wing] += step;
        child.unsavedSince ??= now;
        child.usedSinceTick = true;
      }
      if (inGrace) child.graceMs! -= step;
      left -= step;
      wall += step;
      schedule = this.#evaluate(child, profile, wall, end - left, events);
    }

    if (child.unsavedSince !== null && end - child.unsavedSince >= FLUSH_INTERVAL_MS) this.#save(child);

    const tickDue = child.usedSinceTick && end - child.tickedAt >= TICK_INTERVAL_MS;
    if (events.length === 0 && !announce && !tickDue) return;
    child.tickedAt = end;
    child.usedSinceTick = false;
    events.push({
      type: 'quota_tick',
      remainingTotal: toSeconds(totalLeft(profile, child.day)),
      wingRemaining: wingSeconds(profile, child.day),
    });
    this.#boardChanged = true;
    if (child.sessions.size > 0) {
      for (const listener of this.#listeners) listener.onChildEvents?.(child.id, events);
    }
  }

  /** Works out the state at one instant, adding a message for each visible change. */
  #evaluate(
    child: TrackedChild,
    profile: ChildProfile,
    wall: number,
    monotonic: number,
    events: QuotaEvent[],
  ): ScheduleEvaluation {
    const today = this.#today(wall);
    if (today !== child.day.date) {
      this.#save(child);
      child.day = this.#loadDay(child.id, today);
      child.usedSinceTick = true;
    }

    const schedule = this.#schedule(profile, wall);
    const wing = latestSession(child)?.wing ?? null;
    const left = timeLeft(profile, child.day, wing);

    if (left !== 0 || wing !== 'create') child.graceMs = null;
    else if (child.graceMs === null) child.graceMs = child.mayEarnGrace ? GRACE_MS : null;
    else if (child.graceMs < 1) child.graceMs = null;

    let status: SessionStatus = 'active';
    if (profile.isPaused) status = 'paused';
    else if (!schedule.isOpen) status = 'locked_schedule';
    else if (left === 0 && child.graceMs === null) status = 'locked_quota';
    child.mayEarnGrace = status === 'active' && wing === 'create' && left !== 0;

    if (status !== child.status) {
      child.status = status;
      child.windDown = null; // Devices clear their banner on a state change.
      events.push({ type: 'state_change', status });
    }
    const windDown = status !== 'active' ? null : child.graceMs !== null ? 'grace_2m' : milestoneFor(left);
    if (windDown !== child.windDown) {
      child.windDown = windDown;
      if (windDown) events.push({ type: 'wind_down', level: windDown });
    }

    const isIdle = child.sessions.size > 0 && !activeSession(child, monotonic, this.#idleMs());
    if (isIdle !== child.isIdle) {
      child.isIdle = isIdle;
      this.#boardChanged = true;
      for (const session of child.sessions.values()) this.#saveSession(child, session);
    }
    return schedule;
  }

  #publishBoard(): void {
    if (!this.#boardChanged) return;
    this.#boardChanged = false;
    for (const listener of this.#listeners) listener.onBoardChange?.();
  }

  #today(wall: number): string {
    return localDateTime(wall, this.systemConfig.get('timezone')).date;
  }

  #idleMs(): number {
    return this.systemConfig.get('idle_timeout_seconds') * 1000;
  }

  #schedule(profile: ChildProfile, wall: number): ScheduleEvaluation {
    const override = profile.bedtimeOverrideUntil;
    return evaluateSchedule(
      profile.schedule,
      this.systemConfig.get('timezone'),
      wall,
      override === null ? null : Date.parse(override),
    );
  }

  // --- Storage -----------------------------------------------------------------

  #loadDay(profileId: string, date: string): UsageDay {
    const row = this.#statements.loadDay.get(profileId, date);
    return {
      date,
      usedMs: {
        explore: (row?.seconds_explore ?? 0) * 1000,
        learn: (row?.seconds_learn ?? 0) * 1000,
        play: (row?.seconds_play ?? 0) * 1000,
        create: (row?.seconds_create ?? 0) * 1000,
      },
      bonusMinutes: row?.bonus_minutes ?? 0,
    };
  }

  #save(child: TrackedChild): void {
    if (child.unsavedSince === null) return;
    child.unsavedSince = null;
    this.#writeDay(child);
    for (const session of child.sessions.values()) this.#saveSession(child, session);
  }

  #writeDay({ id, day }: TrackedChild): void {
    this.#statements.saveDay.run(
      id,
      day.date,
      Math.round(day.usedMs.explore / 1000),
      Math.round(day.usedMs.learn / 1000),
      Math.round(day.usedMs.play / 1000),
      Math.round(day.usedMs.create / 1000),
      day.bonusMinutes,
      new Date(this.clock.now()).toISOString(),
    );
  }

  #saveSession(child: TrackedChild, session: LiveSession): void {
    // A restored session has no known activity, so its age is reported as just past the limit.
    const quietMs = Math.min(this.clock.monotonicMs() - session.lastActiveAt, this.#idleMs());
    this.#statements.saveSession.run(
      session.wing,
      session.itemId,
      Number(child.isIdle),
      new Date(this.clock.now() - quietMs).toISOString(),
      session.id,
    );
  }
}

function latestSession(child: TrackedChild): LiveSession | null {
  let latest: LiveSession | null = null;
  for (const session of child.sessions.values()) {
    if (!latest || session.lastActiveAt >= latest.lastActiveAt) latest = session;
  }
  return latest;
}

/** The most recently used session, unless even that one has gone idle. */
function activeSession(child: TrackedChild, now: number, idleMs: number): LiveSession | null {
  const session = latestSession(child);
  return session && now < session.lastActiveAt + idleMs ? session : null;
}

// --- Quota arithmetic. Milliseconds left; `null` means unlimited. -------------

/** Never negative, and free of floating-point crumbs just above zero. */
function clampLeft(ms: number): number {
  return ms < 1 ? 0 : ms;
}

function totalLeft(profile: ChildProfile, day: UsageDay): number | null {
  const weekday = new Date(`${day.date}T00:00:00Z`).getUTCDay();
  const isWeekend = weekday === 0 || weekday === 6;
  const base = isWeekend ? profile.dailyQuotaWeekendMinutes : profile.dailyQuotaWeekdayMinutes;
  if (base === 0) return null;
  let used = 0;
  for (const wing of WINGS) if (!profile.wingQuotas[wing]?.exemptFromTotal) used += day.usedMs[wing];
  return clampLeft((base + day.bonusMinutes) * 60_000 - used);
}

function wingLeft(profile: ChildProfile, day: UsageDay, wing: Wing): number | null {
  const minutes = profile.wingQuotas[wing]?.minutes ?? 0;
  return minutes === 0 ? null : clampLeft(minutes * 60_000 - day.usedMs[wing]);
}

/** Time left where the child is now: the daily total, the wing's own cap, or whichever ends first. */
function timeLeft(profile: ChildProfile, day: UsageDay, wing: Wing | null): number | null {
  const total = totalLeft(profile, day);
  if (wing === null) return total;
  const own = wingLeft(profile, day, wing);
  if (profile.wingQuotas[wing]?.exemptFromTotal || total === null) return own;
  return own === null ? total : Math.min(total, own);
}

function milestoneFor(left: number | null): WindDownLevel | null {
  if (left === null) return null;
  return MILESTONES.find(([, ms]) => left < ms + 1)?.[0] ?? null;
}

/** Milliseconds until the next milestone, or until time runs out. */
function nextMilestone(left: number | null): number {
  if (left === null) return Infinity;
  const next = MILESTONES.findLast(([, ms]) => left >= ms + 1);
  return left - (next?.[1] ?? 0);
}

function toSeconds(ms: number | null): number | null {
  return ms === null ? null : Math.ceil(ms / 1000);
}

function wingSeconds(profile: ChildProfile, day: UsageDay): Record<Wing, number | null> {
  const entries = WINGS.map((wing) => [wing, toSeconds(wingLeft(profile, day, wing))]);
  return Object.fromEntries(entries) as Record<Wing, number | null>;
}
