import { describe, expect, it } from 'vitest';
import {
  describeDrift,
  describeNextOpen,
  formatCountdown,
  formatMinutes,
  formatUptime,
  localParts,
  nextLocalTime,
  serverNow,
} from '../src/lib/time.js';

const NEW_YORK = 'America/New_York';
const at = (iso: string) => Date.parse(iso);

it('formats durations', () => {
  expect([0, 1, 60, 61, 3599, 3600, 5400].map(formatMinutes)).toEqual([
    '0 min', '1 min', '1 min', '2 min', '1h', '1h', '1h 30m',
  ]);
  expect([-3, 5, 119.2, 120].map(formatCountdown)).toEqual(['0:00', '0:05', '2:00', '2:00']);
  expect([0, 59, 3600, 3725, 273_600].map(formatUptime)).toEqual(['0s', '59s', '1h', '1h 2m', '3d 4h']);
});

it('reports only clock differences that matter', () => {
  expect(describeDrift(119_000)).toBeNull();
  expect(describeDrift(-10 * 60_000)).toBe('10 minutes behind this device');
  expect(describeDrift(60 * 60_000)).toBe('1 hour ahead of this device');
  expect(describeDrift(-3 * 86_400_000)).toBe('3 days behind this device');
});

it('runs the KidNet clock on at its own speed', () => {
  const clockIso = '2026-06-01T12:00:00.000Z';
  const clock = { clockIso, realClockIso: clockIso, offsetMs: 0, multiplier: 60 };
  expect(serverNow(clock, 1000, 2000)).toBe(at('2026-06-01T12:01:00Z'));
});

describe('nextLocalTime', () => {
  it('picks later today, or tomorrow once the time has passed', () => {
    const noon = at('2026-06-01T16:00:00Z');
    expect(localParts(noon, NEW_YORK)).toEqual({ date: '2026-06-01', time: '12:00' });
    expect(nextLocalTime('21:00', noon, NEW_YORK)).toBe(at('2026-06-02T01:00:00Z'));
    expect(nextLocalTime('11:00', noon, NEW_YORK)).toBe(at('2026-06-02T15:00:00Z'));
    expect(nextLocalTime('12:00', noon, NEW_YORK)).toBe(at('2026-06-02T16:00:00Z'));
  });

  it('follows daylight saving changes overnight', () => {
    // Clocks go forward on 8 March 2026 and back on 1 November 2026.
    expect(nextLocalTime('08:00', at('2026-03-08T03:00:00Z'), NEW_YORK)).toBe(at('2026-03-08T12:00:00Z'));
    expect(nextLocalTime('08:00', at('2026-11-01T03:00:00Z'), NEW_YORK)).toBe(at('2026-11-01T13:00:00Z'));
  });
});

it('describes the next opening by day', () => {
  const now = at('2026-06-01T23:00:00Z');
  expect(describeNextOpen('2026-06-02T01:00:00Z', now, NEW_YORK)).toMatch(/^today at /);
  expect(describeNextOpen('2026-06-02T11:00:00Z', now, NEW_YORK)).toMatch(/^tomorrow at /);
  expect(describeNextOpen('2026-06-05T11:00:00Z', now, NEW_YORK)).toMatch(/^on \S+ at /);
});
