import type { FastifyRequest } from 'fastify';

export interface ClientIdentity {
  ip: string;
  /** Lowercase `aa:bb:cc:dd:ee:ff`, or `null` when no DHCP lease is known. */
  mac: string | null;
  /** Name the device gave to DHCP, when known. */
  hostname?: string | null;
}

export type IdentifyClient = (request: FastifyRequest) => ClientIdentity;

/** Drops the prefix that dual-stack sockets put on IPv4 addresses. */
export function normalizeIp(ip: string): string {
  return ip.replace(/^::ffff:/i, '');
}

/** Identity from the connection alone, for when there is no DHCP lease file to consult. */
export const identifyByConnection: IdentifyClient = (request) => ({
  ip: normalizeIp(request.ip),
  mac: null,
});
