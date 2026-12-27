import type {
  SessionServerMessage,
  SessionStatus,
  SimQuotaState,
  SimSetQuota,
  WindDownLevel,
} from '@kidnet/shared';
import type { Clock } from '../clock.js';

const WIND_DOWN_10M_MS = 10 * 60 * 1000;
const WIND_DOWN_5M_MS = 5 * 60 * 1000;
const WIND_DOWN_1M_MS = 60 * 1000;
const GRACE_DURATION_MS = 2 * 60 * 1000;

const WIND_DOWN_RANK: Readonly<Record<WindDownLevel, number>> = {
  '10m': 1,
  '5m': 2,
  '1m': 3,
  grace_2m: 4,
};

export type QuotaEvent = Extract<
  SessionServerMessage,
  { type: 'quota_tick' | 'wind_down' | 'state_change' }
>;

export type QuotaListener = (events: readonly QuotaEvent[]) => void;

/**
 * In-memory quota & wind-down simulator for Phase 0 (`KIDNET_DEV_SIM=1` only).
 * Driven by `Clock.monotonicMs()` so it stays immune to wall-clock offsets while
 * advancing cleanly under `VirtualClock` multipliers (`1x`/`10x`/`60x`) and `advance()`.
 */
export class QuotaSimulator {
  readonly #listeners = new Set<QuotaListener>();
  #remainingMs: number | null = null;
  #graceRemainingMs: number | null = null;
  #status: SessionStatus = 'active';
  #inCreateWing = false;
  #windDown: WindDownLevel | null = null;
  #lastSettledMs: number;

  constructor(private readonly clock: Clock) {
    this.#lastSettledMs = clock.monotonicMs();
  }

  subscribe(listener: QuotaListener): () => void {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  }

  /** Settles elapsed monotonic time, broadcasting any newly crossed milestones or ticks. */
  tick(): QuotaEvent[] {
    const events = this.#settle();
    if (events.length > 0) this.#notify(events);
    return events;
  }

  snapshot(): SimQuotaState {
    this.tick();
    return this.#currentState();
  }

  /** Events sent to a freshly connected `/ws/session` client so it reflects current sim state. */
  initialEvents(): QuotaEvent[] {
    this.tick();
    const events: QuotaEvent[] = [
      { type: 'state_change', status: this.#status },
      { type: 'quota_tick', remainingTotal: this.#remainingSeconds(), wingRemaining: {} },
    ];
    if (this.#windDown !== null) {
      events.push({ type: 'wind_down', level: this.#windDown });
    }
    return events;
  }

  update(input: SimSetQuota): SimQuotaState {
    const events: QuotaEvent[] = [...this.#settle()];
    const prevStatus = this.#status;
    const prevWindDown = this.#windDown;

    if (input.reset) {
      this.#remainingMs = null;
      this.#graceRemainingMs = null;
      this.#status = 'active';
      this.#inCreateWing = false;
      this.#windDown = null;
      if (prevStatus !== 'active') {
        events.push({ type: 'state_change', status: 'active' });
      }
      events.push({ type: 'quota_tick', remainingTotal: null, wingRemaining: {} });
      this.#notify(events);
      return this.#currentState();
    }

    if (input.inCreateWing !== undefined) {
      this.#inCreateWing = input.inCreateWing;
    }

    if (input.remainingSeconds !== undefined) {
      this.#remainingMs =
        input.remainingSeconds === null ? null : Math.round(input.remainingSeconds * 1000);
      this.#graceRemainingMs = null;
      // Adding time (or switching to unlimited) while locked by quota resumes automatically
      // unless the caller explicitly pinned a status in the same request.
      if (
        input.status === undefined &&
        this.#status === 'locked_quota' &&
        (this.#remainingMs === null || this.#remainingMs > 0)
      ) {
        this.#status = 'active';
      }
    }

    if (input.status !== undefined) {
      this.#status = input.status;
      if (input.status === 'locked_quota' || input.status === 'locked_schedule') {
        this.#graceRemainingMs = null;
        this.#windDown = null;
      }
    }

    if (this.#status === 'active') {
      if (this.#remainingMs === null) {
        this.#graceRemainingMs = null;
        this.#windDown = null;
      } else if (this.#remainingMs === 0) {
        if (this.#inCreateWing) {
          this.#graceRemainingMs ??= GRACE_DURATION_MS;
          this.#windDown = 'grace_2m';
        } else {
          this.#graceRemainingMs = null;
          this.#windDown = null;
          this.#status = 'locked_quota';
        }
      } else {
        this.#graceRemainingMs = null;
        this.#windDown = milestoneFor(this.#remainingMs);
      }
    }

    if (this.#status !== prevStatus) {
      events.push({ type: 'state_change', status: this.#status });
    }
    if (this.#windDown !== null && this.#windDown !== prevWindDown) {
      events.push({ type: 'wind_down', level: this.#windDown });
    }
    events.push({
      type: 'quota_tick',
      remainingTotal: this.#remainingSeconds(),
      wingRemaining: {},
    });

    this.#notify(events);
    return this.#currentState();
  }

  #settle(): QuotaEvent[] {
    const now = this.clock.monotonicMs();
    const elapsed = Math.max(0, now - this.#lastSettledMs);
    this.#lastSettledMs = now;

    if (elapsed === 0 || this.#status !== 'active' || this.#remainingMs === null) {
      return [];
    }

    const prevRemainingSec = this.#remainingSeconds();
    const prevGraceSec = this.#graceRemainingSeconds();
    const events: QuotaEvent[] = [];

    if (this.#graceRemainingMs === null && this.#remainingMs > 0) {
      const prevMs = this.#remainingMs;
      const nextMs = Math.max(0, prevMs - elapsed);
      const overflowMs = Math.max(0, elapsed - prevMs);
      this.#remainingMs = nextMs;

      this.#emitMilestoneIfCrossed(nextMs, WIND_DOWN_10M_MS, '10m', events);
      this.#emitMilestoneIfCrossed(nextMs, WIND_DOWN_5M_MS, '5m', events);
      this.#emitMilestoneIfCrossed(nextMs, WIND_DOWN_1M_MS, '1m', events);

      if (nextMs === 0) {
        if (this.#inCreateWing) {
          this.#graceRemainingMs = GRACE_DURATION_MS;
          this.#windDown = 'grace_2m';
          events.push({ type: 'wind_down', level: 'grace_2m' });
          if (overflowMs > 0) {
            this.#drainGrace(overflowMs, events);
          }
        } else {
          this.#windDown = null;
          this.#status = 'locked_quota';
          events.push({ type: 'state_change', status: 'locked_quota' });
        }
      }
    } else if (this.#graceRemainingMs !== null) {
      this.#drainGrace(elapsed, events);
    }

    const nextRemainingSec = this.#remainingSeconds();
    const nextGraceSec = this.#graceRemainingSeconds();
    if (
      events.length > 0 ||
      nextRemainingSec !== prevRemainingSec ||
      nextGraceSec !== prevGraceSec
    ) {
      events.push({
        type: 'quota_tick',
        remainingTotal: nextRemainingSec,
        wingRemaining: {},
      });
    }

    return events;
  }

  #emitMilestoneIfCrossed(
    remainingMs: number,
    thresholdMs: number,
    level: WindDownLevel,
    events: QuotaEvent[],
  ): void {
    const currentRank = this.#windDown ? WIND_DOWN_RANK[this.#windDown] : 0;
    if (remainingMs <= thresholdMs && currentRank < WIND_DOWN_RANK[level]) {
      this.#windDown = level;
      events.push({ type: 'wind_down', level });
    }
  }

  #drainGrace(elapsedMs: number, events: QuotaEvent[]): void {
    if (this.#graceRemainingMs === null) return;
    this.#graceRemainingMs = Math.max(0, this.#graceRemainingMs - elapsedMs);
    if (this.#graceRemainingMs === 0) {
      this.#graceRemainingMs = null;
      this.#windDown = null;
      this.#status = 'locked_quota';
      events.push({ type: 'state_change', status: 'locked_quota' });
    }
  }

  #remainingSeconds(): number | null {
    return this.#remainingMs === null ? null : Math.ceil(this.#remainingMs / 1000);
  }

  #graceRemainingSeconds(): number | null {
    return this.#graceRemainingMs === null ? null : Math.ceil(this.#graceRemainingMs / 1000);
  }

  #currentState(): SimQuotaState {
    return {
      remainingSeconds: this.#remainingSeconds(),
      status: this.#status,
      inCreateWing: this.#inCreateWing,
      windDown: this.#windDown,
      graceRemainingSeconds: this.#graceRemainingSeconds(),
    };
  }

  #notify(events: readonly QuotaEvent[]): void {
    for (const listener of this.#listeners) listener(events);
  }
}

function milestoneFor(remainingMs: number): WindDownLevel | null {
  if (remainingMs <= WIND_DOWN_1M_MS) return '1m';
  if (remainingMs <= WIND_DOWN_5M_MS) return '5m';
  if (remainingMs <= WIND_DOWN_10M_MS) return '10m';
  return null;
}
