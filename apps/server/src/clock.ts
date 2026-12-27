import type { ClockSnapshot } from '@kidnet/shared';

export interface Clock {
  /** Appliance wall-clock time in epoch milliseconds. */
  now(): number;
  /** Milliseconds that never go backwards or jump with the wall clock. Use for TTLs and quotas. */
  monotonicMs(): number;
  snapshot(): ClockSnapshot;
}

export function monotonicNow(): number {
  return Number(process.hrtime.bigint()) / 1e6;
}

export const systemClock: Clock = {
  now: () => Date.now(),
  monotonicMs: monotonicNow,
  snapshot() {
    const iso = new Date().toISOString();
    return { clockIso: iso, realClockIso: iso, offsetMs: 0, multiplier: 1 };
  },
};
