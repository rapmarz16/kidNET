import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { NETWORK, type SimDevice } from '@kidnet/shared';
import type { Clock } from '../clock.js';
import { ApiError } from '../errors.js';

const LEASE_SECONDS = 12 * 60 * 60;

const SEED_DEVICES: readonly SimDevice[] = [
  { mac: '3c:22:fb:10:00:01', ip: '10.42.0.50', hostname: 'Parent-Phone', label: 'Parent Phone' },
  { mac: 'f0:18:98:10:00:02', ip: '10.42.0.51', hostname: 'Family-iPad', label: 'Shared Family iPad' },
  { mac: 'a4:77:33:10:00:03', ip: '10.42.0.52', hostname: 'Kid-Tablet', label: 'Kid Personal Tablet' },
  // Locally administered address, like an OS-randomised private MAC.
  { mac: 'da:a1:19:10:00:04', ip: '10.42.0.53', hostname: 'Visitor-Laptop', label: 'Unknown Visitor Laptop' },
];

/** Mock dnsmasq leases, mirrored to a file in dnsmasq's own format. */
export class LeaseRegistry {
  readonly #devices = new Map(SEED_DEVICES.map((device) => [device.mac, device]));
  #activeMac: string = SEED_DEVICES[0]!.mac;

  constructor(
    private readonly leaseFile: string,
    private readonly clock: Clock,
  ) {
    this.#writeLeaseFile();
  }

  get active(): SimDevice {
    return this.#devices.get(this.#activeMac)!;
  }

  list(): SimDevice[] {
    return [...this.#devices.values()];
  }

  findByMac(mac: string): SimDevice | undefined {
    return this.#devices.get(mac);
  }

  findByIp(ip: string): SimDevice | undefined {
    return this.list().find((device) => device.ip === ip);
  }

  select(mac: string): void {
    this.#require(mac);
    this.#activeMac = mac;
  }

  add(device: Omit<SimDevice, 'ip'> & { ip?: string | undefined }): void {
    if (this.#devices.has(device.mac)) {
      throw new ApiError(409, 'duplicate_mac', `${device.mac} is already leased`);
    }
    const ip = device.ip ?? this.#nextFreeIp();
    if (this.findByIp(ip)) throw new ApiError(409, 'duplicate_ip', `${ip} is already leased`);
    this.#devices.set(device.mac, { ...device, ip });
    this.#writeLeaseFile();
  }

  #require(mac: string): SimDevice {
    const device = this.#devices.get(mac);
    if (!device) throw new ApiError(404, 'unknown_device', `No simulated device has MAC ${mac}`);
    return device;
  }

  #nextFreeIp(): string {
    const prefix = NETWORK.dhcpPoolStart.slice(0, NETWORK.dhcpPoolStart.lastIndexOf('.') + 1);
    const last = Number(NETWORK.dhcpPoolEnd.slice(prefix.length));
    for (let host = Number(NETWORK.dhcpPoolStart.slice(prefix.length)); host <= last; host++) {
      if (!this.findByIp(prefix + host)) return prefix + host;
    }
    throw new ApiError(409, 'pool_exhausted', 'The simulated DHCP pool is full');
  }

  #writeLeaseFile(): void {
    // dnsmasq format: <expiry epoch> <mac> <ip> <hostname> <client-id>
    const expiry = Math.floor(this.clock.now() / 1000) + LEASE_SECONDS;
    const lines = this.list().map((d) => `${expiry} ${d.mac} ${d.ip} ${d.hostname} 01:${d.mac}\n`);
    mkdirSync(dirname(this.leaseFile), { recursive: true });
    writeFileSync(this.leaseFile, lines.join(''));
  }
}
