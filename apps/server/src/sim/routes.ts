import {
  simAddDeviceSchema,
  simAdvanceClockSchema,
  simResetCapportSchema,
  simSelectClientSchema,
  simSetClockSchema,
  simSetQuotaSchema,
  type SimState,
} from '@kidnet/shared';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { AckStore } from '../capport/ack-store.js';
import type { LeaseRegistry } from './lease-registry.js';
import { listMockUsb } from './mock-usb.js';
import type { QuotaSimulator } from './quota-sim.js';
import type { VirtualClock } from './virtual-clock.js';

export interface Simulator {
  clock: VirtualClock;
  leases: LeaseRegistry;
  quota: QuotaSimulator;
}

const usbQuerySchema = z.object({ path: z.string().default('') });

/** Every mutation answers with the full simulator state, so the panel never needs a second request. */
export function registerSimRoutes(
  app: FastifyInstance,
  { clock, leases, quota }: Simulator,
  acks: AckStore,
  mockUsbDir: string,
  /** Runs the real session and quota checks, so simulated time drives them too. */
  tick: (announce?: boolean) => void,
): void {
  const state = (): SimState => ({
    clock: clock.snapshot(),
    activeMac: leases.active.mac,
    devices: leases.list().map((device) => ({ ...device, acked: acks.isAcked(device) })),
    quota: quota.snapshot(),
  });

  app.get('/api/dev/sim/state', state);

  app.post('/api/dev/sim/active-client', (request) => {
    leases.select(simSelectClientSchema.parse(request.body).mac);
    return state();
  });

  app.post('/api/dev/sim/devices', (request, reply) => {
    leases.add(simAddDeviceSchema.parse(request.body));
    return reply.code(201).send(state());
  });

  app.post('/api/dev/sim/capport/reset', (request) => {
    const { mac } = simResetCapportSchema.parse(request.body ?? {});
    acks.reset(mac === undefined ? undefined : { mac, ip: '' });
    return state();
  });

  app.post('/api/dev/sim/clock', (request) => {
    const { offsetMs, multiplier } = simSetClockSchema.parse(request.body);
    tick(); // Time so far passed at the old speed and date.
    if (multiplier !== undefined) clock.setMultiplier(multiplier);
    if (offsetMs !== undefined) clock.setOffset(offsetMs);
    tick();
    return state();
  });

  app.post('/api/dev/sim/clock/advance', (request) => {
    clock.advance(simAdvanceClockSchema.parse(request.body).seconds);
    quota.tick();
    tick(true);
    return state();
  });

  app.post('/api/dev/sim/clock/reset', () => {
    tick();
    clock.reset();
    tick();
    return state();
  });

  app.post('/api/dev/sim/quota', (request) => {
    quota.update(simSetQuotaSchema.parse(request.body));
    return state();
  });

  app.get('/api/dev/sim/usb', (request) =>
    listMockUsb(mockUsbDir, usbQuerySchema.parse(request.query).path),
  );
}
