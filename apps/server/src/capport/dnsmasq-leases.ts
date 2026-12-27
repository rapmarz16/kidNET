import { readFileSync, statSync } from 'node:fs';
import { ipSchema, macSchema } from '@kidnet/shared';
import type { Clock } from '../clock.js';
import { normalizeIp, type IdentifyClient } from './client-identity.js';

interface Lease {
  /** Epoch milliseconds; `Infinity` for dnsmasq's never-expiring `0`. */
  expiresAt: number;
  mac: string;
  /** `null` when the device did not send one. */
  hostname: string | null;
}

/** Leases per IP, in file order. */
type LeaseTable = ReadonlyMap<string, readonly Lease[]>;

const EMPTY: LeaseTable = new Map();
/** Guard against corrupt, runaway, or non-regular files causing high memory use. */
export const MAX_LEASE_FILE_BYTES = 2 * 1024 * 1024;

/** Reads MAC addresses from the lease file that dnsmasq maintains. */
export class DnsmasqLeases {
  #table = EMPTY;
  #fileKey: string | null = null;

  constructor(
    private readonly leaseFile: string,
    private readonly clock: Clock,
  ) {}

  findMac(ip: string): string | null {
    return this.find(ip)?.mac ?? null;
  }

  find(ip: string): Pick<Lease, 'mac' | 'hostname'> | null {
    this.#refresh();
    const now = this.clock.now();
    // Expiry is checked per lookup, because a lease can lapse without the file changing.
    return this.#table.get(ip)?.findLast((lease) => lease.expiresAt > now) ?? null;
  }

  #refresh(): void {
    try {
      // Stat before reading: if dnsmasq writes in between, the next lookup sees a new key and re-reads.
      const stat = statSync(this.leaseFile);
      if (!stat.isFile() || stat.size > MAX_LEASE_FILE_BYTES) {
        this.#table = EMPTY;
        this.#fileKey = null;
        return;
      }
      const fileKey = `${stat.ino}:${stat.mtimeMs}:${stat.ctimeMs}:${stat.size}`;
      if (fileKey === this.#fileKey) return;
      this.#table = parseLeases(readFileSync(this.leaseFile, 'utf8'));
      this.#fileKey = fileKey;
    } catch {
      // No readable lease file means no known MACs, e.g. before dnsmasq has started.
      this.#table = EMPTY;
      this.#fileKey = null;
    }
  }
}

/** Parses `<expiry> <mac> <ip> <hostname> <client-id>` lines, skipping anything else. */
export function parseLeases(text: string): LeaseTable {
  const table = new Map<string, Lease[]>();
  for (const line of text.split('\n')) {
    const fields = line.trim().split(/\s+/);
    // dnsmasq rewrites the file in place, so a read can catch a half-written line. Requiring a
    // field after the IP stops `10.42.0.5` being accepted from a truncated `10.42.0.53`.
    if (fields.length < 4) continue;
    const [expiry, rawMac, rawIp, hostname] = fields;
    const mac = macSchema.safeParse(rawMac);
    const ip = ipSchema.safeParse(rawIp);
    if (!/^\d+$/.test(expiry!) || !mac.success || !ip.success) continue;

    const seconds = Number(expiry);
    const lease = {
      expiresAt: seconds === 0 ? Infinity : seconds * 1000,
      mac: mac.data,
      hostname: hostname === '*' ? null : hostname!,
    };
    const leases = table.get(ip.data);
    if (leases) leases.push(lease);
    else table.set(ip.data, [lease]);
  }
  return table;
}

/** Identity on the appliance: the client IP from nginx, plus its MAC from the DHCP lease. */
export function createDnsmasqIdentity(leaseFile: string, clock: Clock): IdentifyClient {
  const leases = new DnsmasqLeases(leaseFile, clock);
  return (request) => {
    const ip = normalizeIp(request.ip);
    const lease = leases.find(ip);
    return { ip, mac: lease?.mac ?? null, hostname: lease?.hostname };
  };
}
