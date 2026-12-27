import type { ClockMultiplier, ClockSnapshot } from '@kidnet/shared';
import { monotonicNow, type Clock } from '../clock.js';

export interface TimeSource {
  now(): number;
  monotonicMs(): number;
}

const realTime: TimeSource = { now: () => Date.now(), monotonicMs: monotonicNow };

/**
 * Controllable clock for the dev simulator. Running fast and advancing move both
 * the wall clock and the monotonic clock; setting an offset is a wall-clock jump
 * only, exactly like a parent correcting the time on a real Pi.
 */
export class VirtualClock implements Clock {
  #offsetMs = 0;
  #monotonicSkewMs = 0;
  #multiplier: ClockMultiplier = 1;
  #settledAt: number;

  constructor(private readonly source: TimeSource = realTime) {
    this.#settledAt = source.monotonicMs();
  }

  now(): number {
    this.#settle();
    return this.source.now() + this.#offsetMs;
  }

  monotonicMs(): number {
    this.#settle();
    return this.source.monotonicMs() + this.#monotonicSkewMs;
  }

  snapshot(): ClockSnapshot {
    this.#settle();
    const real = this.source.now();
    return {
      clockIso: new Date(real + this.#offsetMs).toISOString(),
      realClockIso: new Date(real).toISOString(),
      offsetMs: Math.round(this.#offsetMs),
      multiplier: this.#multiplier,
    };
  }

  setOffset(offsetMs: number): void {
    this.#settle();
    this.#offsetMs = offsetMs;
  }

  /** Jumps the wall clock to a given time, like `setOffset`. */
  setNow(epochMs: number): void {
    this.setOffset(epochMs - this.source.now());
  }

  setMultiplier(multiplier: ClockMultiplier): void {
    this.#settle();
    this.#multiplier = multiplier;
  }

  advance(seconds: number): void {
    this.#settle();
    this.#skip(seconds * 1000);
  }

  /** Back to real time at 1x. The monotonic clock keeps its lead, because it must not go backwards. */
  reset(): void {
    this.#settle();
    this.#offsetMs = 0;
    this.#multiplier = 1;
  }

  /** Banks the extra time gained since the last call at the current multiplier. */
  #settle(): void {
    const now = this.source.monotonicMs();
    this.#skip((now - this.#settledAt) * (this.#multiplier - 1));
    this.#settledAt = now;
  }

  #skip(ms: number): void {
    this.#offsetMs += ms;
    this.#monotonicSkewMs += ms;
  }
}
