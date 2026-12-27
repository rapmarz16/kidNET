import type { Schedule } from '@kidnet/shared';
import { addDays, localDateTime, localToEpoch, weekdayOf } from './local-time.js';

/** A full week, plus today's weekday again for a window that has already passed. */
const HORIZON_DAYS = 8;

export interface ScheduleEvaluation {
  isOpen: boolean;
  /** Why it is open: `null` when closed, or when no limits apply. */
  source: 'schedule' | 'override' | null;
  /** Epoch ms, or `null` when closed or open beyond the horizon. */
  closesAt: number | null;
  /** Epoch ms, or `null` when open or closed beyond the horizon. */
  nextOpenAt: number | null;
}

type Interval = [start: number, end: number];

/**
 * Evaluates allowed hours at one instant. A day missing from the schedule is unrestricted, and a
 * day with an empty list is closed. A bedtime override opens the time from now until it ends.
 */
export function evaluateSchedule(
  schedule: Schedule,
  timezone: string,
  now: number,
  overrideUntil: number | null = null,
): ScheduleEvaluation {
  if (Object.keys(schedule).length === 0) {
    return { isOpen: true, source: null, closesAt: null, nextOpenAt: null };
  }

  const today = localDateTime(now, timezone).date;
  const windows: Interval[] = [];
  for (let offset = 0; offset <= HORIZON_DAYS; offset++) {
    const date = addDays(today, offset);
    for (const [start, end] of schedule[weekdayOf(date)] ?? [['00:00', '24:00']]) {
      windows.push([
        localToEpoch(date, minutesOf(start!), timezone),
        localToEpoch(date, minutesOf(end!), timezone),
      ]);
    }
  }
  const scheduled = windows.some(([start, end]) => start <= now && now < end);
  if (overrideUntil !== null && overrideUntil > now) windows.push([now, overrideUntil]);

  // Touching windows, such as 20:00-24:00 then 00:00-08:00, are one opening.
  const openings: Interval[] = [];
  for (const [start, end] of windows.sort((a, b) => a[0] - b[0])) {
    const last = openings.at(-1);
    if (last && start <= last[1]) last[1] = Math.max(last[1], end);
    else openings.push([start, end]);
  }

  const horizon = localToEpoch(addDays(today, HORIZON_DAYS + 1), 0, timezone);
  const current = openings.find(([start, end]) => start <= now && now < end);
  if (current) {
    return {
      isOpen: true,
      source: scheduled ? 'schedule' : 'override',
      closesAt: current[1] >= horizon ? null : current[1],
      nextOpenAt: null,
    };
  }
  const next = openings.find(([start]) => start > now);
  return { isOpen: false, source: null, closesAt: null, nextOpenAt: next?.[0] ?? null };
}

function minutesOf(time: string): number {
  return Number(time.slice(0, 2)) * 60 + Number(time.slice(3));
}
