import { mkdirSync, renameSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { capportSchema } from '@kidnet/shared';
import type { FastifyInstance } from 'fastify';
import { describe, expect, it } from 'vitest';
import { DnsmasqLeases, MAX_LEASE_FILE_BYTES } from '../src/capport/dnsmasq-leases.js';
import { loadConfig } from '../src/config/index.js';
import { VirtualClock } from '../src/sim/virtual-clock.js';
import { tempDir, testApp } from './helpers.js';

const NOW = 1_800_000_000; // seconds
const TABLET = 'a4:77:33:10:00:03';
const PHONE = '3c:22:fb:10:00:01';

const line = (mac: string, ip: string, expiry = NOW + 3600) =>
  `${expiry} ${mac} ${ip} Some-Device 01:${mac}\n`;

/** Each write gets a distinct mtime, however coarse the filesystem's timestamps are. */
function leaseFile(text?: string) {
  const path = join(tempDir(), 'dnsmasq.leases');
  let mtime = 1_000;
  const write = (content: string) => {
    writeFileSync(path, content);
    utimesSync(path, ++mtime, mtime);
  };
  if (text !== undefined) write(text);
  return { path, write, mtime: () => mtime };
}

function lookup(path: string) {
  const time = { wall: NOW * 1000, mono: 0 };
  const clock = new VirtualClock({ now: () => time.wall, monotonicMs: () => time.mono });
  return { leases: new DnsmasqLeases(path, clock), clock };
}

describe('DnsmasqLeases', () => {
  it('finds and normalises the MAC leased to an IP', () => {
    const file = leaseFile(line(TABLET.toUpperCase(), '10.42.0.52') + line(PHONE, '10.42.0.50'));
    const { leases } = lookup(file.path);
    expect(leases.findMac('10.42.0.52')).toBe(TABLET);
    expect(leases.findMac('10.42.0.50')).toBe(PHONE);
    expect(leases.findMac('10.42.0.5')).toBeNull();
    expect(leases.find('10.42.0.52')?.hostname).toBe('Some-Device');
  });

  it('treats the hostname * as unknown', () => {
    const file = leaseFile(`${NOW + 60} ${TABLET} 10.42.0.52 * *\n`);
    expect(lookup(file.path).leases.find('10.42.0.52')).toMatchObject({ mac: TABLET, hostname: null });
  });

  it('drops a lease when the clock passes its expiry, but never one with expiry 0', () => {
    const file = leaseFile(line(TABLET, '10.42.0.52', NOW + 60) + line(PHONE, '10.42.0.50', 0));
    const { leases, clock } = lookup(file.path);
    clock.advance(59);
    expect(leases.findMac('10.42.0.52')).toBe(TABLET);
    clock.advance(1);
    expect(leases.findMac('10.42.0.52')).toBeNull();
    clock.advance(10 * 365 * 86_400);
    expect(leases.findMac('10.42.0.50')).toBe(PHONE);
  });

  it('uses the last unexpired entry for a duplicated IP', () => {
    const ip = '10.42.0.52';
    const later = leaseFile(line(TABLET, ip) + line(PHONE, ip));
    expect(lookup(later.path).leases.findMac(ip)).toBe(PHONE);
    const lastExpired = leaseFile(line(TABLET, ip) + line(PHONE, ip, NOW - 1));
    expect(lookup(lastExpired.path).leases.findMac(ip)).toBe(TABLET);
  });

  it('skips malformed, IPv6 and truncated lines', () => {
    const file = leaseFile(
      [
        'garbage',
        '',
        'duid 00:01:00:01:2a:bb',
        `soon ${PHONE} 10.42.0.60 host *`,
        `-5 ${PHONE} 10.42.0.61 host *`,
        `${NOW + 60} not-a-mac 10.42.0.62 host *`,
        `${NOW + 60} ${PHONE} 10.42.0.999 host *`,
        `${NOW + 60} 12345 fd00::10 host 00:01:00:01`,
        `${NOW + 60} ${TABLET} 10.42.0.52 * *\r`,
        `${NOW + 60} ${PHONE} 10.42.0.5`, // cut short while writing 10.42.0.53
      ].join('\n'),
    );
    const { leases } = lookup(file.path);
    expect(leases.findMac('10.42.0.52')).toBe(TABLET);
    for (const ip of ['10.42.0.60', '10.42.0.61', '10.42.0.62', '10.42.0.999', 'fd00::10', '10.42.0.5']) {
      expect(leases.findMac(ip)).toBeNull();
    }
  });

  it('copes with a file that is missing, appears, empties, disappears or is unreadable', () => {
    const file = leaseFile();
    const { leases } = lookup(file.path);
    const find = () => leases.findMac('10.42.0.52');
    expect(find()).toBeNull();
    file.write(line(TABLET, '10.42.0.52'));
    expect(find()).toBe(TABLET);
    file.write('');
    expect(find()).toBeNull();
    file.write(line(TABLET, '10.42.0.52'));
    expect(find()).toBe(TABLET);
    rmSync(file.path);
    expect(find()).toBeNull();
    mkdirSync(file.path);
    expect(find()).toBeNull();
  });

  it('falls back to empty when the lease file exceeds the 2 MiB size cap or is not a regular file', () => {
    const ip = '10.42.0.52';
    const file = leaseFile(line(TABLET, ip));
    const { leases } = lookup(file.path);
    expect(leases.findMac(ip)).toBe(TABLET);

    // Oversized file (> 2 MiB) clears any previously cached leases without reading it into memory.
    const oversized = line(TABLET, ip) + ' '.repeat(MAX_LEASE_FILE_BYTES);
    expect(Buffer.byteLength(oversized)).toBeGreaterThan(MAX_LEASE_FILE_BYTES);
    file.write(oversized);
    expect(leases.findMac(ip)).toBeNull();

    // Recovery once the lease file returns to a normal size.
    file.write(line(PHONE, ip));
    expect(leases.findMac(ip)).toBe(PHONE);

    // Replacing the file with a directory (non-regular file) also clears cached leases.
    rmSync(file.path);
    mkdirSync(file.path);
    expect(leases.findMac(ip)).toBeNull();
  });

  it('invalidates the cache on mtime, size, or inode/file replacement', () => {
    const ip = '10.42.0.52';
    const file = leaseFile(line(TABLET, ip));
    const { leases } = lookup(file.path);
    expect(leases.findMac(ip)).toBe(TABLET);

    // Atomic replacement with an identical size and identical mtime produces a new inode.
    const replacement = `${file.path}.tmp`;
    const sameLengthContent = line(PHONE, ip);
    expect(sameLengthContent.length).toBe(line(TABLET, ip).length);
    writeFileSync(replacement, sameLengthContent);
    utimesSync(replacement, file.mtime(), file.mtime());
    renameSync(replacement, file.path);
    expect(leases.findMac(ip)).toBe(PHONE);

    file.write(line(TABLET, ip)); // new mtime
    expect(leases.findMac(ip)).toBe(TABLET);

    writeFileSync(file.path, line(TABLET, ip) + line(PHONE, ip)); // new size
    utimesSync(file.path, file.mtime(), file.mtime());
    expect(leases.findMac(ip)).toBe(PHONE);
  });
});

describe('KIDNET_LEASE_FILE', () => {
  it('defaults to the dnsmasq path only on Linux without the simulator', () => {
    expect(loadConfig({}, 'linux').leaseFile).toBe('/run/kidnet/dnsmasq.leases');
    expect(loadConfig({ KIDNET_DEV_SIM: '1' }, 'linux').leaseFile).toBeNull();
    expect(loadConfig({}, 'win32').leaseFile).toBeNull();
    const explicit = resolve('some.leases');
    expect(loadConfig({ KIDNET_LEASE_FILE: explicit }, 'win32').leaseFile).toBe(explicit);
  });
});

describe('captive portal with dnsmasq leases', () => {
  const from = (ip: string) => ({ 'x-forwarded-for': ip });
  const ack = (app: FastifyInstance, ip: string) =>
    app.inject({ method: 'POST', url: '/api/capport/ack', headers: from(ip) });
  const isCaptive = async (app: FastifyInstance, ip: string, remoteAddress?: string) => {
    const response = await app.inject({ url: '/api/capport', headers: from(ip), remoteAddress });
    return capportSchema.parse(response.json()).captive;
  };
  const start = (path: string) => testApp({ KIDNET_DEV_SIM: '0', KIDNET_LEASE_FILE: path });

  it('ties the ack to the MAC, not the IP', async () => {
    const file = leaseFile(line(TABLET, '10.42.0.52', 0) + line(PHONE, '10.42.0.50', 0));
    const app = await start(file.path);
    await ack(app, '10.42.0.52');
    expect(await isCaptive(app, '10.42.0.52')).toBe(false);
    expect(await isCaptive(app, '::ffff:10.42.0.52')).toBe(false);
    expect(await isCaptive(app, '10.42.0.50')).toBe(true);

    // The tablet moves to a new address and the phone inherits its old one.
    file.write(line(PHONE, '10.42.0.52', 0) + line(TABLET, '10.42.0.77', 0));
    expect(await isCaptive(app, '10.42.0.77')).toBe(false);
    expect(await isCaptive(app, '10.42.0.52')).toBe(true);
  });

  it('only believes X-Forwarded-For from loopback', async () => {
    const file = leaseFile(line(TABLET, '10.42.0.52', 0));
    const app = await start(file.path);
    await ack(app, '10.42.0.52');
    expect(await isCaptive(app, '10.42.0.52', '10.42.0.99')).toBe(true);
  });

  it('falls back to the IP when there is no lease file', async () => {
    const app = await start(join(tempDir(), 'missing.leases'));
    await ack(app, '10.42.0.52');
    expect(await isCaptive(app, '10.42.0.52')).toBe(false);
    expect(await isCaptive(app, '10.42.0.53')).toBe(true);
  });

  it('redirects /gen_204 before ack and returns 204 after ack', async () => {
    const file = leaseFile(line(TABLET, '10.42.0.52', 0));
    const app = await start(file.path);

    const before = await app.inject({ url: '/gen_204', headers: from('10.42.0.52') });
    expect(before.statusCode).toBe(302);
    expect(before.headers.location).toBe('http://kid.net/welcome');

    await ack(app, '10.42.0.52');
    const after = await app.inject({ url: '/gen_204', headers: from('10.42.0.52') });
    expect(after.statusCode).toBe(204);
    expect(after.body).toBe('');
  });
});
