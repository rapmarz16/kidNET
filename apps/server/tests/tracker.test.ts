import { describe, expect, it, vi } from 'vitest';
import { tracked } from './services.js';

const WED = '2026-07-15';
const THU = '2026-07-16';

describe('daily totals', () => {
  it('separates weekday and weekend budgets, and treats 0 as unlimited', () => {
    const rules = { dailyQuotaWeekdayMinutes: 30, dailyQuotaWeekendMinutes: 0 };
    const wednesday = tracked(rules);
    const saturday = tracked(rules, { start: '2026-07-18T12:00:00Z' });
    expect(wednesday.tracker.read(wednesday.id).remainingTotalSeconds).toBe(1800);
    expect(saturday.tracker.read(saturday.id).remainingTotalSeconds).toBeNull();
    // Still Friday evening in New York.
    const friday = tracked(rules, { start: '2026-07-18T02:00:00Z', timezone: 'America/New_York' });
    expect(friday.tracker.read(friday.id).remainingTotalSeconds).toBe(1800);
  });

  it('counts time only inside a wing, and ignores wall-clock jumps', () => {
    const { tracker, id, go, play, clock } = tracked({ dailyQuotaWeekdayMinutes: 30 });
    play(120);
    expect(tracker.read(id).remainingTotalSeconds).toBe(1800);
    go('learn');
    play(120);
    clock.setOffset(3 * 3_600_000); // still Wednesday
    tracker.tickAll();
    expect(tracker.read(id)).toMatchObject({ remainingTotalSeconds: 1680, usedTodaySeconds: 120 });
  });

  it('counts a child once when two devices are active', () => {
    const { tracker, id, addSession, go, clock } = tracked({ dailyQuotaWeekdayMinutes: 30 });
    go('play');
    addSession('s2');
    tracker.heartbeat('s2', { wing: 'play', itemId: null, active: true });
    clock.advance(60);
    tracker.tickAll();
    expect(tracker.read(id).remainingTotalSeconds).toBe(1740);
  });

  it('adds bonus minutes and unlocks straight away', () => {
    const { tracker, id, go, play, take, ledger, events } = tracked({ dailyQuotaWeekdayMinutes: 1 });
    go('play');
    play(60);
    expect(tracker.read(id).status).toBe('locked_quota');
    take();
    tracker.addBonus(id, 15);
    expect(events.at(-1)).toMatchObject({ type: 'quota_tick', remainingTotal: 900 });
    expect(take()).toEqual([{ type: 'state_change', status: 'active' }]);
    expect(ledger(WED)).toMatchObject({ bonus_minutes: 15, seconds_play: 60 });
  });
});

describe('midnight rollover', () => {
  it('splits usage at local midnight, and drops the bonus', () => {
    const { tracker, id, go, clock, ledger } = tracked(
      { dailyQuotaWeekdayMinutes: 30 },
      { start: '2026-07-16T03:58:00Z', timezone: 'America/New_York' }, // 23:58 on Wednesday
    );
    tracker.addBonus(id, 10);
    go('play');
    clock.advance(200);
    tracker.tickAll();
    expect(ledger(WED)).toMatchObject({ seconds_play: 120, bonus_minutes: 10 });
    expect(tracker.read(id)).toMatchObject({ remainingTotalSeconds: 1720, bonusMinutesToday: 0 });
    tracker.detach('s1');
    expect(ledger(THU)).toMatchObject({ seconds_play: 80, bonus_minutes: 0 });
  });

  it('unlocks an exhausted child at midnight', () => {
    const { tracker, id, go, play, clock, take } = tracked(
      { dailyQuotaWeekdayMinutes: 1 }, { start: '2026-07-15T23:00:00Z' },
    );
    go('play');
    play(60);
    take();
    clock.advance(3600);
    tracker.tickAll();
    expect(take()).toEqual([
      { type: 'state_change', status: 'active' },
      { type: 'wind_down', level: '1m' },
    ]);
    expect(tracker.read(id).remainingTotalSeconds).toBe(60);
  });
});

describe('per-wing quotas', () => {
  it('locks only the wing whose cap ran out', () => {
    const { tracker, id, go, play } = tracked({
      dailyQuotaWeekdayMinutes: 60, wingQuotas: { play: { minutes: 5 } },
    });
    go('play');
    play(300);
    expect(tracker.read(id)).toMatchObject({
      status: 'locked_quota', remainingTotalSeconds: 3300, wingRemaining: { play: 0, learn: null },
    });
    go('learn');
    expect(tracker.read(id).status).toBe('active');
    go('play');
    expect(tracker.read(id).status).toBe('locked_quota');
  });

  it('keeps exempt wings out of the total and open after it runs out', () => {
    const { tracker, id, go, play } = tracked({
      dailyQuotaWeekdayMinutes: 2, wingQuotas: { learn: { minutes: 0, exemptFromTotal: true } },
    });
    go('learn');
    play(600);
    expect(tracker.read(id)).toMatchObject({ remainingTotalSeconds: 120, usedTodaySeconds: 600, windDown: null });
    go('play');
    play(120);
    expect(tracker.read(id).status).toBe('locked_quota');
    go('learn');
    expect(tracker.read(id).status).toBe('active');
  });

  it('gives an exempt wing its own cap', () => {
    const { tracker, id, go, play } = tracked({
      dailyQuotaWeekdayMinutes: 60, wingQuotas: { learn: { minutes: 10, exemptFromTotal: true } },
    });
    go('learn');
    play(600);
    expect(tracker.read(id)).toMatchObject({ status: 'locked_quota', remainingTotalSeconds: 3600 });
  });
});

describe('idle pause', () => {
  it('stops after exactly 5 minutes and resumes on the next touch', () => {
    const { tracker, id, go, clock, db } = tracked({ dailyQuotaWeekdayMinutes: 60 });
    go('play');
    clock.advance(1800);
    tracker.tickAll();
    expect(tracker.read(id)).toMatchObject({ isIdle: true, status: 'active', remainingTotalSeconds: 3300 });
    expect(db.prepare('SELECT is_idle FROM sessions').pluck().get()).toBe(1);

    go('play', false); // a background heartbeat is not activity
    clock.advance(60);
    tracker.tickAll();
    expect(tracker.read(id).remainingTotalSeconds).toBe(3300);

    tracker.activity('s1');
    expect(tracker.read(id).isIdle).toBe(false);
    clock.advance(60);
    tracker.tickAll();
    expect(tracker.read(id).remainingTotalSeconds).toBe(3240);
  });

  it('follows the configured threshold', () => {
    const { tracker, id, go, clock, systemConfig } = tracked({ dailyQuotaWeekdayMinutes: 60 });
    systemConfig.set('idle_timeout_seconds', 30);
    go('play');
    clock.advance(600);
    tracker.tickAll();
    expect(tracker.read(id).usedTodaySeconds).toBe(30);
  });
});

describe('saving usage', () => {
  it('writes at most once per 30 seconds', () => {
    const { tracker, go, clock, ledger } = tracked();
    go('play');
    const seen: Array<number | undefined> = [];
    for (let second = 1; second <= 61; second++) {
      clock.advance(1);
      tracker.tickAll();
      const saved = ledger(WED)?.seconds_play;
      if (saved !== seen.at(-1)) seen.push(saved);
    }
    expect(seen).toEqual([30, 60]);
  });

  it.each<[string, (t: ReturnType<typeof tracked>) => void]>([
    ['a wing switch', ({ go }) => go('learn')],
    ['a pause', ({ tracker, profiles, id }) => tracker.change(id, () => profiles.setPaused(id, true))],
    ['a sign-out', ({ tracker }) => tracker.detach('s1')],
    ['shutdown', ({ tracker }) => tracker.close()],
  ])('writes immediately on %s', (_name, trigger) => {
    const t = tracked();
    t.go('play');
    t.clock.advance(7);
    expect(t.ledger(WED)).toBeUndefined();
    trigger(t);
    expect(t.ledger(WED)).toMatchObject({ seconds_play: 7, seconds_learn: 0 });
  });

  it('continues from saved usage after a restart, idle until the child returns', () => {
    const t = tracked({ dailyQuotaWeekdayMinutes: 60 });
    t.go('play');
    t.clock.advance(100);
    t.tracker.close();
    const restarted = t.newTracker();
    restarted.restore();
    t.clock.advance(100);
    restarted.tickAll();
    expect(restarted.read(t.id)).toMatchObject({
      isSignedIn: true, isIdle: true, currentWing: 'play', remainingTotalSeconds: 3500,
    });
  });
});

describe('wind-down', () => {
  it('announces 10m, 5m and 1m, then locks', () => {
    const { tracker, go, play, take } = tracked({ dailyQuotaWeekdayMinutes: 11 });
    go('play');
    const levels: unknown[] = [];
    for (const seconds of [59, 1, 299, 1, 239, 1, 59, 1]) {
      play(seconds);
      tracker.tickAll();
      levels.push(take());
    }
    expect(levels).toEqual([
      [], [{ type: 'wind_down', level: '10m' }],
      [], [{ type: 'wind_down', level: '5m' }],
      [], [{ type: 'wind_down', level: '1m' }],
      [], [{ type: 'state_change', status: 'locked_quota' }],
    ]);
  });

  it('announces every milestone when one tick covers them all', () => {
    const { tracker, go, clock, take, systemConfig } = tracked({ dailyQuotaWeekdayMinutes: 11 });
    systemConfig.set('idle_timeout_seconds', 3600);
    go('play');
    clock.advance(900);
    tracker.tickAll();
    expect(take()).toEqual([
      { type: 'wind_down', level: '10m' },
      { type: 'wind_down', level: '5m' },
      { type: 'wind_down', level: '1m' },
      { type: 'state_change', status: 'locked_quota' },
    ]);
  });

  it('gives Create 2 minutes to save, once', () => {
    const { tracker, id, go, play, take, clock, ledger } = tracked({ dailyQuotaWeekdayMinutes: 1 });
    go('create');
    take();
    play(60);
    expect(take()).toEqual([{ type: 'wind_down', level: 'grace_2m' }]);
    expect(tracker.read(id)).toMatchObject({
      status: 'active', windDown: 'grace_2m', remainingTotalSeconds: 0,
      graceEndsAt: new Date(clock.now() + 120_000).toISOString(),
    });
    clock.advance(119);
    tracker.tickAll();
    expect(take()).toEqual([]);
    clock.advance(1);
    tracker.tickAll();
    expect(take()).toEqual([{ type: 'state_change', status: 'locked_quota' }]);
    expect(tracker.read(id).graceEndsAt).toBeNull();
    go('play');
    go('create');
    expect(tracker.read(id).status).toBe('locked_quota');
    tracker.detach('s1');
    expect(ledger(WED)).toMatchObject({ seconds_create: 60 });
  });

  it('ends the grace when the child leaves Create or gets more time', () => {
    const left = tracked({ dailyQuotaWeekdayMinutes: 1 });
    left.go('create');
    left.play(60);
    left.go('play');
    expect(left.tracker.read(left.id).status).toBe('locked_quota');

    const topped = tracked({ dailyQuotaWeekdayMinutes: 1 });
    topped.go('create');
    topped.play(60);
    topped.tracker.addBonus(topped.id, 30);
    expect(topped.tracker.read(topped.id)).toMatchObject({ status: 'active', windDown: null, graceEndsAt: null });
  });

  it('freezes the grace during a pause', () => {
    const { tracker, id, go, play, clock, profiles, take } = tracked({ dailyQuotaWeekdayMinutes: 1 });
    go('create');
    play(60);
    clock.advance(30);
    tracker.change(id, () => profiles.setPaused(id, true));
    clock.advance(600);
    tracker.tickAll();
    take();
    tracker.change(id, () => profiles.setPaused(id, false));
    expect(take()).toEqual([{ type: 'state_change', status: 'active' }, { type: 'wind_down', level: 'grace_2m' }]);
    expect(tracker.read(id).graceEndsAt).toBe(new Date(clock.now() + 90_000).toISOString());
  });
});

describe('schedule and pause', () => {
  it('stops counting at bedtime and reopens with an override', () => {
    const { tracker, id, go, clock, take, profiles } = tracked({
      dailyQuotaWeekdayMinutes: 60, schedule: { wed: [['07:00', '12:02']] },
    });
    go('create');
    clock.advance(240);
    tracker.tickAll();
    expect(take()).toEqual([{ type: 'state_change', status: 'locked_schedule' }]);
    expect(tracker.read(id)).toMatchObject({
      usedTodaySeconds: 120, scheduleState: { isOpen: false, nextOpenAt: '2026-07-16T00:00:00.000Z' },
    });
    tracker.change(id, () => profiles.setBedtimeOverride(id, '2026-07-15T12:30:00.000Z'));
    expect(tracker.read(id)).toMatchObject({ status: 'active', scheduleState: { source: 'override' } });
    clock.advance(26 * 60);
    tracker.tickAll();
    expect(tracker.read(id).status).toBe('locked_schedule');
  });

  it('puts a pause above bedtime, and bedtime above an empty quota', () => {
    const { tracker, id, go, play, profiles } = tracked({ dailyQuotaWeekdayMinutes: 1 });
    go('play');
    play(60);
    tracker.change(id, () => profiles.update(id, { schedule: { wed: [] } }));
    expect(tracker.read(id).status).toBe('locked_schedule');
    tracker.change(id, () => profiles.setPaused(id, true));
    expect(tracker.read(id).status).toBe('paused');
  });
});

describe('board changes', () => {
  it('fires for sign-in, wing, idle and sign-out, but not for a quiet tick', () => {
    const { tracker, go, clock } = tracked();
    const onBoardChange = vi.fn();
    tracker.subscribe({ onBoardChange });
    const count = (action: () => void) => {
      onBoardChange.mockClear();
      action();
      return onBoardChange.mock.calls.length;
    };
    expect(count(() => go('play'))).toBe(1);
    expect(count(() => { clock.advance(1); tracker.tickAll(); })).toBe(0);
    expect(count(() => { clock.advance(400); tracker.tickAll(); })).toBe(1);
    expect(count(() => { clock.advance(400); tracker.tickAll(); })).toBe(0);
    expect(count(() => tracker.detach('s1'))).toBe(1);
  });
});
