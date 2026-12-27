import { describe, expect, it } from 'vitest';
import {
  AGE_TIERS,
  AGE_TIER_INFO,
  apiErrorSchema,
  arcadeClientMessageSchema,
  arcadeRoomIdSchema,
  arcadeServerMessageSchema,
  capportSchema,
  fridgeClientMessageSchema,
  fridgeServerMessageSchema,
  isAllowedSpdx,
  macSchema,
  sessionClientMessageSchema,
  sessionServerMessageSchema,
  simAddDeviceSchema,
  simQuotaStateSchema,
  simSetClockSchema,
  simSetQuotaSchema,
} from '../src/index.js';

const iso = '2026-01-01T00:00:00.000Z';
const clock = { clockIso: iso, realClockIso: iso, offsetMs: 0, multiplier: 1 };

describe('constants', () => {
  it('describes every age tier without gaps', () => {
    expect(AGE_TIERS.map((tier) => AGE_TIER_INFO[tier].range)).toEqual(['4–6', '7–9', '10–12', '13+']);
  });

  it('matches license ids exactly', () => {
    expect(isAllowedSpdx('AGPL-3.0')).toBe(true);
    expect(isAllowedSpdx('CC-BY-NC-SA-4.0')).toBe(false);
    expect(isAllowedSpdx('mit')).toBe(false);
  });
});

describe('capport and error envelopes', () => {
  it('validates RFC 8908 documents', () => {
    const captive = {
      captive: true,
      'user-portal-url': 'http://kid.net/welcome',
      'venue-info-url': 'http://kid.net',
    };
    expect(capportSchema.parse(captive)).toEqual(captive);
    expect(capportSchema.safeParse({ captive: false }).success).toBe(true);
    expect(capportSchema.safeParse({ 'venue-info-url': 'http://kid.net' }).success).toBe(false);
    expect(capportSchema.safeParse({ captive: true, 'user-portal-url': 'welcome' }).success).toBe(false);
  });

  it('validates the error envelope', () => {
    expect(apiErrorSchema.safeParse({ error: { code: 'x', message: 'y' } }).success).toBe(true);
    expect(apiErrorSchema.safeParse({ error: 'x' }).success).toBe(false);
    expect(apiErrorSchema.safeParse({ error: { message: 'y' } }).success).toBe(false);
  });
});

describe('WebSocket messages', () => {
  const position = { posX: 1, posY: 2, rotationDeg: 0, zIndex: 0 };
  const player = { id: 'p1', name: 'Ada', ready: true };

  it.each([
    [sessionClientMessageSchema, { type: 'heartbeat', wing: 'play', itemId: null, active: true }],
    [sessionClientMessageSchema, { type: 'activity' }],
    [sessionClientMessageSchema, { type: 'ping', nonce: 'a' }],
    [sessionServerMessageSchema, { type: 'welcome', clock, heartbeatIntervalMs: 15000 }],
    [sessionServerMessageSchema, { type: 'quota_tick', remainingTotal: null, wingRemaining: { play: 60 } }],
    [sessionServerMessageSchema, { type: 'wind_down', level: 'grace_2m' }],
    [sessionServerMessageSchema, { type: 'state_change', status: 'locked_quota' }],
    [sessionServerMessageSchema, { type: 'error', error: { code: 'x', message: 'y' } }],
    [fridgeClientMessageSchema, { type: 'add', kind: 'note', payload: { text: 'hi' }, ...position }],
    [fridgeClientMessageSchema, { type: 'move', id: 'm1', ...position }],
    [fridgeServerMessageSchema, { type: 'snapshot', items: [] }],
    [arcadeClientMessageSchema, { type: 'move', move: { column: 3 } }],
    [arcadeServerMessageSchema, { type: 'state', players: [player], turnPlayerId: 'p1', state: {} }],
    [arcadeServerMessageSchema, { type: 'finish', winnerId: null }],
  ])('accepts %#', (schema, message) => {
    expect(schema.parse(message)).toEqual(message);
  });

  it.each([
    [sessionClientMessageSchema, { type: 'heartbeat', wing: 'shop', itemId: null, active: true }],
    [sessionClientMessageSchema, { type: 'quota_tick' }],
    [sessionServerMessageSchema, { type: 'wind_down', level: '3m' }],
    [sessionServerMessageSchema, { type: 'state_change', status: 'asleep' }],
    [fridgeClientMessageSchema, { type: 'move', id: 'm1' }],
    [fridgeClientMessageSchema, { type: 'add', kind: 'virus', payload: {}, ...position }],
    [arcadeClientMessageSchema, { type: 'finish', winnerId: 'me' }],
  ])('rejects %#', (schema, message) => {
    expect(schema.safeParse(message).success).toBe(false);
  });

  it('restricts arcade room ids', () => {
    expect(arcadeRoomIdSchema.safeParse('room_1').success).toBe(true);
    expect(arcadeRoomIdSchema.safeParse('../room').success).toBe(false);
  });
});

describe('simulator requests', () => {
  it('normalises MAC addresses', () => {
    expect(macSchema.parse('AA-BB-CC-DD-EE-FF')).toBe('aa:bb:cc:dd:ee:ff');
    expect(macSchema.safeParse('aa:bb:cc:dd:ee').success).toBe(false);
    expect(macSchema.safeParse('aa:bb-cc:dd-ee:ff').success).toBe(false);
  });

  it('rejects unusable clock and device requests', () => {
    expect(simSetClockSchema.safeParse({}).success).toBe(false);
    expect(simSetClockSchema.safeParse({ multiplier: 7 }).success).toBe(false);
    const device = { mac: '02:00:00:00:00:01', label: 'Test' };
    expect(simAddDeviceSchema.safeParse({ ...device, hostname: 'a\n1 b' }).success).toBe(false);
  });

  it('validates simulator quota schemas', () => {
    const quota = {
      remainingSeconds: 600,
      status: 'active',
      inCreateWing: true,
      windDown: '10m',
      graceRemainingSeconds: null,
    };
    expect(simQuotaStateSchema.parse(quota)).toEqual(quota);
    expect(simSetQuotaSchema.parse({ remainingSeconds: null })).toEqual({ remainingSeconds: null });
    expect(simSetQuotaSchema.parse({ reset: true })).toEqual({ reset: true });
    expect(simSetQuotaSchema.safeParse({}).success).toBe(false);
    expect(simSetQuotaSchema.safeParse({ remainingSeconds: -5 }).success).toBe(false);
  });
});
