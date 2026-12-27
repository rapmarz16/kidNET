import { describe, expect, it } from 'vitest';
import {
  currentWindDown,
  effectiveRemaining,
  isWingCapReached,
  pillTone,
  windDownCopy,
} from '../src/lib/session-view.js';

describe('effectiveRemaining', () => {
  it('uses whichever limit ends first', () => {
    expect(effectiveRemaining(900, { play: 300 }, 'play', 'active')).toBe(300);
    expect(effectiveRemaining(200, { play: 300 }, 'play', 'active')).toBe(200);
    expect(effectiveRemaining(null, { play: 300 }, 'play', 'active')).toBe(300);
    expect(effectiveRemaining(900, { play: 300 }, null, 'active')).toBe(900);
    expect(effectiveRemaining(null, {}, null, 'active')).toBeNull();
  });

  it('recognizes a wing that is exempt from the daily total', () => {
    expect(effectiveRemaining(0, { learn: null }, 'learn', 'active')).toBeNull();
    expect(effectiveRemaining(0, { learn: 120 }, 'learn', 'active')).toBe(120);
    expect(effectiveRemaining(0, { learn: null }, 'learn', 'locked_quota')).toBe(0);
  });

  it('does not mistake the save grace for an exempt wing', () => {
    expect(effectiveRemaining(0, { create: null }, 'create', 'active', 'grace_2m')).toBe(0);
  });
});

it('drops a milestone once more time is available', () => {
  expect(currentWindDown('5m', 300)).toBe('5m');
  expect(currentWindDown('5m', 1200)).toBeNull();
  expect(currentWindDown('grace_2m', 0)).toBe('grace_2m');
  expect(currentWindDown('grace_2m', 900)).toBeNull();
  expect(currentWindDown('10m', null)).toBeNull();
});

it('tells a used-up wing from a used-up day', () => {
  expect(isWingCapReached('locked_quota', 'play', 600, { play: 0 })).toBe(true);
  expect(isWingCapReached('locked_quota', 'play', null, { play: 0 })).toBe(true);
  expect(isWingCapReached('locked_quota', 'play', 0, { play: 0 })).toBe(false);
  expect(isWingCapReached('locked_schedule', 'play', 600, { play: 0 })).toBe(false);
  expect(isWingCapReached('locked_quota', null, 0, {})).toBe(false);
});

it('warms the time pill as time runs out', () => {
  expect([null, 601, 600, 301, 300, 0].map(pillTone)).toEqual(['calm', 'calm', 'amber', 'amber', 'coral', 'coral']);
});

it('keeps numbers out of the text when a child hides them', () => {
  for (const level of ['10m', '5m', '1m', 'grace_2m'] as const) expect(windDownCopy(level, true)).not.toMatch(/\d/);
});
