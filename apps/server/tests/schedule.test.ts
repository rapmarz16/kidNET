import type { Schedule } from '@kidnet/shared';
import { describe, expect, it } from 'vitest';
import { localDateTime, localToEpoch } from '../src/quota/local-time.js';
import { evaluateSchedule } from '../src/quota/schedule.js';

const at = (iso: string) => Date.parse(iso);
const isoOrNull = (ms: number | null) => (ms === null ? null : new Date(ms).toISOString());
const evaluate = (schedule: Schedule, timezone: string, now: string, override?: string) => {
  const result = evaluateSchedule(schedule, timezone, at(now), override ? at(override) : null);
  return { ...result, closesAt: isoOrNull(result.closesAt), nextOpenAt: isoOrNull(result.nextOpenAt) };
};

describe('local time', () => {
  it('uses the configured zone for the date and weekday', () => {
    const instant = at('2026-07-19T03:30:00Z'); // Sunday in UTC
    expect(localDateTime(instant, 'UTC')).toEqual({ date: '2026-07-19', weekday: 'sun' });
    expect(localDateTime(instant, 'America/New_York')).toEqual({ date: '2026-07-18', weekday: 'sat' });
    expect(localDateTime(at('2026-07-19T20:00:00Z'), 'Asia/Tokyo')).toEqual({ date: '2026-07-20', weekday: 'mon' });
  });

  it.each([
    ['2026-07-15', 7 * 60, 'America/New_York', '2026-07-15T11:00:00.000Z'],
    ['2026-01-15', 7 * 60, 'America/New_York', '2026-01-15T12:00:00.000Z'],
    ['2026-07-15', 0, 'Asia/Kolkata', '2026-07-14T18:30:00.000Z'],
    ['2026-03-08', 150, 'America/New_York', '2026-03-08T07:30:00.000Z'], // 02:30 is skipped
    ['2026-11-01', 90, 'America/New_York', '2026-11-01T05:30:00.000Z'], // 01:30 happens twice
  ])('converts %s +%i min in %s', (date, minutes, timezone, expected) => {
    expect(new Date(localToEpoch(date, minutes, timezone)).toISOString()).toBe(expected);
  });
});

describe('evaluateSchedule', () => {
  const school: Schedule = {
    mon: [['07:00', '08:00'], ['15:30', '19:30']],
    tue: [],
    wed: [['07:00', '19:30']],
  };

  it('is always open without a schedule', () => {
    expect(evaluate({}, 'UTC', '2026-07-15T03:00:00Z')).toEqual({
      isOpen: true, source: null, closesAt: null, nextOpenAt: null,
    });
  });

  it.each([
    ['2026-07-13T06:59:59Z', false, null, '2026-07-13T07:00:00.000Z'],
    ['2026-07-13T07:00:00Z', true, '2026-07-13T08:00:00.000Z', null],
    ['2026-07-13T08:00:00Z', false, null, '2026-07-13T15:30:00.000Z'],
    ['2026-07-13T19:30:00Z', false, null, '2026-07-15T07:00:00.000Z'], // Tuesday is closed
    ['2026-07-15T19:30:00Z', false, null, '2026-07-16T00:00:00.000Z'], // Thursday has no limits
    ['2026-07-16T12:00:00Z', true, '2026-07-20T00:00:00.000Z', null], // until Monday
  ])('evaluates several windows at %s', (now, isOpen, closesAt, nextOpenAt) => {
    expect(evaluate(school, 'UTC', now)).toMatchObject({ isOpen, closesAt, nextOpenAt });
  });

  it('applies windows in the configured time zone', () => {
    const schedule: Schedule = { tue: [], wed: [['07:00', '19:30']], thu: [] };
    const open = (now: string) => evaluate(schedule, 'America/New_York', now).isOpen;
    expect(open('2026-07-15T10:59:59Z')).toBe(false); // 06:59 in New York
    expect(open('2026-07-15T11:00:00Z')).toBe(true);
    expect(open('2026-07-15T23:29:59Z')).toBe(true);
    expect(open('2026-07-15T23:30:00Z')).toBe(false);
  });

  it('opens until a bedtime override ends, then closes', () => {
    const until = '2026-07-15T21:00:00Z';
    expect(evaluate(school, 'UTC', '2026-07-15T20:00:00Z', until)).toEqual({
      isOpen: true, source: 'override', closesAt: '2026-07-15T21:00:00.000Z', nextOpenAt: null,
    });
    expect(evaluate(school, 'UTC', '2026-07-15T19:00:00Z', until)).toMatchObject({
      source: 'schedule', closesAt: '2026-07-15T21:00:00.000Z',
    });
    expect(evaluate(school, 'UTC', '2026-07-15T21:00:00Z', until).isOpen).toBe(false);
  });

  it('finds the same weekday next week, or nothing when every day is closed', () => {
    const closed: Schedule = { mon: [], tue: [], wed: [], thu: [], fri: [], sat: [], sun: [] };
    expect(evaluate(closed, 'UTC', '2026-07-15T12:00:00Z')).toMatchObject({ isOpen: false, nextOpenAt: null });
    expect(evaluate({ ...closed, wed: [['08:00', '09:00']] }, 'UTC', '2026-07-15T12:00:00Z').nextOpenAt)
      .toBe('2026-07-22T08:00:00.000Z');
  });
});
