import { CAPPORT_ACK_TTL_MS } from '@kidnet/shared';
import type { Clock } from '../clock.js';
import type { ClientIdentity } from './client-identity.js';

/**
 * In-memory record of clients that tapped "Enter KidNet". Keyed by MAC when it is
 * known, so a recycled IP address does not inherit another device's state.
 */
export class AckStore {
  readonly #expiry = new Map<string, number>();

  constructor(private readonly clock: Clock) {}

  ack(client: ClientIdentity): void {
    const now = this.clock.monotonicMs();
    for (const [key, expiresAt] of this.#expiry) {
      if (expiresAt <= now) this.#expiry.delete(key);
    }
    this.#expiry.set(keyOf(client), now + CAPPORT_ACK_TTL_MS);
  }

  get size(): number {
    return this.#expiry.size;
  }

  isAcked(client: ClientIdentity): boolean {
    const key = keyOf(client);
    const expiresAt = this.#expiry.get(key);
    if (expiresAt === undefined) return false;
    if (expiresAt <= this.clock.monotonicMs()) {
      this.#expiry.delete(key);
      return false;
    }
    return true;
  }

  reset(client?: ClientIdentity): void {
    if (client) this.#expiry.delete(keyOf(client));
    else this.#expiry.clear();
  }
}

function keyOf(client: ClientIdentity): string {
  return client.mac ? `mac:${client.mac}` : `ip:${client.ip}`;
}
