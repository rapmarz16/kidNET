import { apiErrorSchema, capportSchema, healthSchema } from '@kidnet/shared';
import type { FastifyInstance } from 'fastify';
import { describe, expect, it } from 'vitest';
import { CONTENT_SECURITY_POLICY, buildContentSecurityPolicy } from '../src/app.js';
import { AckStore } from '../src/capport/ack-store.js';
import { VirtualClock } from '../src/sim/virtual-clock.js';
import { simApp, testApp } from './helpers.js';

const KID = { 'x-kidnet-sim-mac': 'a4:77:33:10:00:03' };
const PARENT = { 'x-kidnet-sim-mac': '3c:22:fb:10:00:01' };

const PROBES = [
  ['/hotspot-detect.html', 200, '<HTML><HEAD><TITLE>Success</TITLE></HEAD><BODY>Success</BODY></HTML>'],
  ['/generate_204', 204, ''],
  ['/gen_204', 204, ''],
  ['/connecttest.txt', 200, 'Microsoft Connect Test'],
  ['/ncsi.txt', 200, 'Microsoft NCSI'],
  ['/canonical.html', 200, expect.stringMatching(/^<meta http-equiv="refresh" .*\/>success$/)],
] as const;

const isCaptive = async (app: FastifyInstance, headers: Record<string, string>, remoteAddress?: string) =>
  capportSchema.parse((await app.inject({ url: '/api/capport', headers, remoteAddress })).json()).captive;

const ack = (app: FastifyInstance, headers: Record<string, string>, remoteAddress?: string) =>
  app.inject({ method: 'POST', url: '/api/capport/ack', headers, remoteAddress });

describe('GET /api/health', () => {
  it('reports the documented shape', async () => {
    const app = await testApp();
    const response = await app.inject('/api/health');
    const health = healthSchema.strict().parse(response.json());
    expect(health).toMatchObject({
      status: 'ok',
      walMode: true,
      devSimEnabled: false,
      schemaVersion: 2,
      clockOffsetMs: 0,
      clockMultiplier: 1,
    });
  });
});

describe('response conventions', () => {
  it('sends tightened CSP and referrer-policy in prod mode vs dev mode', async () => {
    const prod = await testApp();
    const dev = await simApp();

    for (const url of ['/api/health', '/missing']) {
      const prodRes = await prod.inject(url);
      expect(prodRes.headers['content-security-policy']).toBe(CONTENT_SECURITY_POLICY);
      expect(prodRes.headers['content-security-policy']).toContain("connect-src 'self' ws://kid.net");
      expect(prodRes.headers['content-security-policy']).toContain("object-src 'none'");
      expect(prodRes.headers['content-security-policy']).not.toMatch(/ws:\s|wss:/);
      expect(prodRes.headers['referrer-policy']).toBe('no-referrer');

      const devRes = await dev.inject(url);
      expect(devRes.headers['content-security-policy']).toBe(buildContentSecurityPolicy(true));
      expect(devRes.headers['content-security-policy']).toContain('ws://127.0.0.1:3000');
      expect(devRes.headers['content-security-policy']).toContain("object-src 'none'");
      expect(devRes.headers['referrer-policy']).toBe('no-referrer');
    }
  });

  it('uses the error envelope for 404, 405, 413, 415, malformed JSON and unexpected failures', async () => {
    const app = await simApp();
    app.get('/boom', () => {
      throw new Error('secret detail');
    });
    app.get('/method-err', () => {
      throw Object.assign(new Error('Method not allowed'), { statusCode: 405 });
    });
    app.post('/small', { bodyLimit: 8 }, () => ({ ok: true }));

    const missing = await app.inject('/missing');
    const malformed = await app.inject({
      method: 'POST',
      url: '/api/dev/sim/clock',
      headers: { 'content-type': 'application/json' },
      payload: '{',
    });
    const methodNotAllowed = await app.inject('/method-err');
    const tooLarge = await app.inject({
      method: 'POST',
      url: '/small',
      headers: { 'content-type': 'application/json' },
      payload: JSON.stringify({ data: '0123456789abcdef' }),
    });
    const unsupportedMedia = await app.inject({
      method: 'POST',
      url: '/api/dev/sim/clock',
      headers: { 'content-type': 'application/xml' },
      payload: '<clock/>',
    });
    const boom = await app.inject('/boom');
    expect(
      [missing, malformed, methodNotAllowed, tooLarge, unsupportedMedia, boom].map((r) => [
        r.statusCode,
        apiErrorSchema.parse(r.json()).error.code,
      ]),
    ).toEqual([
      [404, 'not_found'],
      [400, 'bad_request'],
      [405, 'method_not_allowed'],
      [413, 'payload_too_large'],
      [415, 'unsupported_media_type'],
      [500, 'internal_error'],
    ]);
    expect(boom.body).not.toContain('secret detail');
  });
});

describe('AckStore', () => {
  it('lazily deletes expired entries during isAcked()', () => {
    const time = { wall: 1_000_000, mono: 1_000 };
    const clock = new VirtualClock({ now: () => time.wall, monotonicMs: () => time.mono });
    const store = new AckStore(clock);
    const client = { mac: 'a4:77:33:10:00:03', ip: '10.42.0.52' };

    store.ack(client);
    expect(store.size).toBe(1);
    expect(store.isAcked(client)).toBe(true);

    clock.advance(12 * 3600);
    expect(store.isAcked(client)).toBe(false);
    expect(store.size).toBe(0);
  });
});

describe('captive portal', () => {
  it('serves RFC 8908 JSON before and after ack', async () => {
    const app = await simApp();
    const before = await app.inject({ url: '/api/capport', headers: KID });
    expect(before.headers['content-type']).toContain('application/captive+json');
    expect(before.json()).toEqual({
      captive: true,
      'user-portal-url': 'http://kid.net/welcome',
      'venue-info-url': 'http://kid.net',
    });
    expect((await ack(app, KID)).json()).toEqual({ ok: true, redirect: 'http://kid.net' });
    const after = await app.inject({ url: '/api/capport', headers: KID });
    expect(after.json()).toEqual({ captive: false, 'venue-info-url': 'http://kid.net' });
  });

  it.each(PROBES)('%s redirects until that client acks', async (url, status, body) => {
    const app = await simApp();
    const probe = (headers: Record<string, string>) => app.inject({ url, headers });

    const before = await probe(KID);
    expect(before.statusCode).toBe(302);
    expect(before.headers.location).toBe('http://kid.net/welcome');

    await ack(app, KID);
    const after = await probe(KID);
    expect(after.statusCode).toBe(status);
    expect(after.body).toEqual(body);
    expect((await probe(PARENT)).statusCode).toBe(302);
  });

  it('isolates clients by MAC, and by IP when the MAC is unknown', async () => {
    const app = await simApp();
    await ack(app, KID);
    expect(await isCaptive(app, KID)).toBe(false);
    expect(await isCaptive(app, PARENT)).toBe(true);
    expect(await isCaptive(app, { 'x-kidnet-sim-ip': '10.42.0.52' })).toBe(false); // same lease
    expect(await isCaptive(app, { ...PARENT, 'x-kidnet-sim-ip': '10.42.0.52' })).toBe(true); // recycled IP

    await ack(app, { 'x-kidnet-sim-ip': '10.42.0.99' });
    expect(await isCaptive(app, { 'x-kidnet-sim-ip': '10.42.0.99' })).toBe(false);
    expect(await isCaptive(app, { 'x-kidnet-sim-ip': '10.42.0.98' })).toBe(true);
  });

  it('expires an ack after 12 hours of elapsed time, not on wall-clock jumps', async () => {
    const app = await simApp();
    const post = (url: string, payload: object) => app.inject({ method: 'POST', url, payload });
    await ack(app, KID);
    await post('/api/dev/sim/clock', { offsetMs: 48 * 3_600_000 });
    expect(await isCaptive(app, KID)).toBe(false);
    await post('/api/dev/sim/clock/advance', { seconds: 12 * 3600 - 60 });
    expect(await isCaptive(app, KID)).toBe(false);
    await post('/api/dev/sim/clock/advance', { seconds: 60 });
    expect(await isCaptive(app, KID)).toBe(true);
  });

  it('without the simulator, uses the nginx-supplied IP and ignores simulator headers', async () => {
    const app = await testApp();
    const from = (ip: string) => ({ 'x-forwarded-for': ip });
    await ack(app, from('10.42.0.60'));
    expect(await isCaptive(app, from('10.42.0.60'))).toBe(false);
    expect(await isCaptive(app, from('10.42.0.61'))).toBe(true);
    expect(await isCaptive(app, { ...from('10.42.0.60'), ...PARENT })).toBe(false);
    // Only the local proxy may name another client.
    expect(await isCaptive(app, from('10.42.0.60'), '10.42.0.77')).toBe(true);
  });
});
