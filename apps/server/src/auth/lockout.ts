import type { FastifyReply } from 'fastify';
import type { ClientIdentity } from '../capport/client-identity.js';
import type { Clock } from '../clock.js';
import { ApiError } from '../errors.js';

export const MAX_FAILURES = 5;
export const KID_LOCKOUT_MS = 60_000;
export const PARENT_LOCKOUT_MS = 5 * 60_000;

/** Bounds memory if a client keeps changing its address. */
const MAX_TRACKED_CLIENTS = 1000;

interface Attempts {
  failures: number;
  lockedUntil: number;
}

/** Counts consecutive wrong guesses per client, in elapsed time so clock changes cannot end a lock. */
export class Lockout {
  readonly #clients = new Map<string, Attempts>();

  constructor(
    private readonly clock: Clock,
    private readonly lockMs: number,
  ) {}

  /**
   * Call before checking a secret. The attempt counts as a failure until `succeed()`, so guesses
   * sent in parallel cannot slip past the limit while earlier ones are still being hashed.
   * Returns true when this attempt used up the last try.
   */
  begin(client: ClientIdentity, reply: FastifyReply, scope?: string): boolean {
    const key = scopedKey(client, scope);
    const now = this.clock.monotonicMs();
    let attempts = this.#clients.get(key);
    if (attempts && attempts.lockedUntil > now) {
      const seconds = Math.ceil((attempts.lockedUntil - now) / 1000);
      reply.header('retry-after', String(seconds));
      throw new ApiError(429, 'rate_limited', `Too many tries. Please wait ${seconds} seconds.`);
    }
    if (!attempts || attempts.failures >= MAX_FAILURES) attempts = { failures: 0, lockedUntil: 0 };
    attempts.failures += 1;
    const isLast = attempts.failures >= MAX_FAILURES;
    if (isLast) attempts.lockedUntil = now + this.lockMs;

    // Re-inserting keeps the map ordered by last attempt, so the stalest client is dropped first.
    this.#clients.delete(key);
    this.#clients.set(key, attempts);
    if (this.#clients.size > MAX_TRACKED_CLIENTS) {
      this.#clients.delete(this.#clients.keys().next().value!);
    }
    return isLast;
  }

  succeed(client: ClientIdentity, scope?: string): void {
    this.#clients.delete(scopedKey(client, scope));
  }
}

function keyOf(client: ClientIdentity): string {
  return client.mac ? `mac:${client.mac}` : `ip:${client.ip}`;
}

function scopedKey(client: ClientIdentity, scope?: string): string {
  const base = keyOf(client);
  return scope === undefined ? base : `${base}:${scope}`;
}
