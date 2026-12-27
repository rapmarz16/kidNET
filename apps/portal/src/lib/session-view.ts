import type { SessionStatus, WindDownLevel, Wing } from '@kidnet/shared';

export type WingRemaining = Partial<Record<Wing, number | null>>;

const LEVEL_SECONDS: Record<WindDownLevel, number> = { '10m': 600, '5m': 300, '1m': 60, grace_2m: 0 };

/**
 * Seconds left where the child is now; `null` means no limit. The server never says that a wing is
 * exempt from the daily total, but being active there with no total left can only mean that, or
 * the save grace.
 */
export function effectiveRemaining(
  total: number | null,
  wingRemaining: WingRemaining,
  wing: Wing | null,
  status: SessionStatus | null,
  level: WindDownLevel | null = null,
): number | null {
  const own = wing === null ? null : (wingRemaining[wing] ?? null);
  if (total === null) return own;
  if (total === 0 && wing !== null && status === 'active' && own !== 0 && level !== 'grace_2m') return own;
  return own === null ? total : Math.min(total, own);
}

/** The server announces a milestone but not its end, e.g. after bonus time or leaving a capped wing. */
export function currentWindDown(level: WindDownLevel | null, left: number | null): WindDownLevel | null {
  if (level === null || left === null) return null;
  // A second of slack covers rounding between the notice and the tick that follows it.
  return left <= LEVEL_SECONDS[level] + 1 ? level : null;
}

/** True when only this wing's own cap ran out, so the rest of KidNet is still open. */
export function isWingCapReached(
  status: SessionStatus | null,
  wing: Wing | null,
  total: number | null,
  wingRemaining: WingRemaining,
): boolean {
  return status === 'locked_quota' && wing !== null && wingRemaining[wing] === 0 && total !== 0;
}

export type PillTone = 'calm' | 'amber' | 'coral';

export function pillTone(left: number | null): PillTone {
  if (left === null || left > 600) return 'calm';
  return left > 300 ? 'amber' : 'coral';
}

/** Share of the ring to fill. An hour or more reads as full. */
export function ringShare(left: number | null): number {
  return left === null ? 1 : Math.min(1, Math.max(0, left / 3600));
}

const WIND_DOWN_COPY: Record<WindDownLevel, { digits: string; plain: string }> = {
  '10m': {
    digits: '10 minutes left today — start wrapping up!',
    plain: 'It’s nearly time to stop — start wrapping up!',
  },
  '5m': {
    digits: '5 minutes left — good moment to save your work.',
    plain: 'Just a little longer — good moment to save your work.',
  },
  '1m': {
    digits: '1 minute left — almost time to say goodbye!',
    plain: 'Almost time to say goodbye!',
  },
  grace_2m: {
    digits: 'Time is up! Let’s save your masterpiece.',
    plain: 'Time is up! Let’s save your masterpiece.',
  },
};

export function windDownCopy(level: WindDownLevel, hideDigits: boolean): string {
  return WIND_DOWN_COPY[level][hideDigits ? 'plain' : 'digits'];
}
