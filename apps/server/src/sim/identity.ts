import { SIM_IP_HEADER, SIM_MAC_HEADER, ipSchema, macSchema } from '@kidnet/shared';
import type { FastifyRequest } from 'fastify';
import type { IdentifyClient } from '../capport/client-identity.js';
import { ApiError } from '../errors.js';
import type { LeaseRegistry } from './lease-registry.js';

/** Simulated identity: explicit headers first, then whichever device is selected in the panel. */
export function createSimIdentity(leases: LeaseRegistry): IdentifyClient {
  return (request) => {
    const mac = readHeader(request, SIM_MAC_HEADER, macSchema);
    const ip = readHeader(request, SIM_IP_HEADER, ipSchema);
    if (mac) {
      const lease = leases.findByMac(mac);
      return { mac, ip: ip ?? lease?.ip ?? request.ip, hostname: lease?.hostname };
    }
    if (ip) {
      const lease = leases.findByIp(ip);
      return { ip, mac: lease?.mac ?? null, hostname: lease?.hostname };
    }
    const { active } = leases;
    return { ip: active.ip, mac: active.mac, hostname: active.hostname };
  };
}

function readHeader(
  request: FastifyRequest,
  name: string,
  schema: typeof macSchema | typeof ipSchema,
): string | undefined {
  const value = request.headers[name];
  if (value === undefined) return undefined;
  const parsed = schema.safeParse(value);
  if (!parsed.success) throw new ApiError(400, 'bad_sim_header', `Invalid ${name} header`);
  return parsed.data;
}
