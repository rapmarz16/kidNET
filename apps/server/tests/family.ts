import type { ChildSession, CreateProfile, SetupResult } from '@kidnet/shared';
import type { FastifyInstance, InjectOptions } from 'fastify';
import { expect } from 'vitest';
import { simApp } from './helpers.js';

export const PASSCODE = 'let-me-in';
export const PIN = '1234';
/** Wednesday, noon UTC. */
export const WEDNESDAY_NOON = '2026-07-15T12:00:00.000Z';

export const MAC = {
  parent: '3c:22:fb:10:00:01',
  ipad: 'f0:18:98:10:00:02',
  tablet: 'a4:77:33:10:00:03',
  visitor: 'da:a1:19:10:00:04',
} as const;

/** One browser: a device plus the cookie it was last given. */
export class Browser {
  cookie: string | undefined;

  constructor(
    readonly app: FastifyInstance,
    readonly mac: string,
  ) {}

  async request(method: InjectOptions['method'], url: string, payload?: object) {
    const response = await this.app.inject({
      method,
      url,
      ...(payload && { payload }),
      headers: { 'x-kidnet-sim-mac': this.mac, ...(this.cookie && { cookie: this.cookie }) },
    });
    const setCookie = response.headers['set-cookie'];
    if (setCookie) this.cookie = String(setCookie).split(';')[0];
    return response;
  }

  get(url: string) {
    return this.request('GET', url);
  }

  post(url: string, payload?: object) {
    return this.request('POST', url, payload);
  }

  /** `[status, error code]`, for asserting on failures. */
  async outcome(method: InjectOptions['method'], url: string, payload?: object) {
    const response = await this.request(method, url, payload);
    return [response.statusCode, response.json().error?.code];
  }

  async me(): Promise<ChildSession> {
    const response = await this.get('/api/session/me');
    expect(response.statusCode, response.body).toBe(200);
    return response.json();
  }
}

export const ADA: CreateProfile = {
  name: 'Ada',
  avatarKey: 'fox',
  ageTier: 2,
  pin: PIN,
  dailyQuotaWeekdayMinutes: 20,
  dailyQuotaWeekendMinutes: 40,
};
export const BEN: CreateProfile = { name: 'Ben', avatarKey: 'owl', ageTier: 3, pin: '5678' };

/** A set-up household at a fixed simulated time, with the parent signed in. */
export async function household(app?: FastifyInstance, profiles: CreateProfile[] = [ADA, BEN]) {
  app ??= await simApp();
  const parent = new Browser(app, MAC.parent);
  const response = await parent.post('/api/setup/complete', {
    passcode: PASSCODE,
    ssid: 'KidNet',
    timezone: 'UTC',
    isoTime: WEDNESDAY_NOON,
    profiles,
  });
  expect(response.statusCode, response.body).toBe(200);
  const setup: SetupResult = response.json();
  const [ada, ben] = setup.profiles.map((profile) => profile.id);
  const browser = (mac: string) => new Browser(app, mac);
  const advance = (seconds: number) =>
    app.inject({ method: 'POST', url: '/api/dev/sim/clock/advance', payload: { seconds } });
  const signIn = async (mac: string, profileId: string, pin: string = PIN) => {
    const child = browser(mac);
    const login = await child.post('/api/auth/kid/login', { profileId, pin });
    expect(login.statusCode, login.body).toBe(200);
    return child;
  };
  return { app, parent, setup, ada: ada!, ben: ben!, browser, advance, signIn };
}
