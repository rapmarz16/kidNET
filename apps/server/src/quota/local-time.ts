import { WEEKDAYS, type Weekday } from '@kidnet/shared';

const DAY_MS = 24 * 60 * 60_000;

const formatters = new Map<string, Intl.DateTimeFormat>();

function formatterFor(timezone: string): Intl.DateTimeFormat {
  let formatter = formatters.get(timezone);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat('en-US', {
      timeZone: timezone,
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
    formatters.set(timezone, formatter);
  }
  return formatter;
}

/** The local clock reading, encoded as if it were UTC. */
function localAsUtc(epochMs: number, timezone: string): number {
  const parts: Record<string, number> = {};
  for (const { type, value } of formatterFor(timezone).formatToParts(epochMs)) {
    parts[type] = Number(value);
  }
  return Date.UTC(parts.year!, parts.month! - 1, parts.day!, parts.hour!, parts.minute!, parts.second!);
}

export interface LocalDateTime {
  /** `YYYY-MM-DD`. */
  date: string;
  weekday: Weekday;
}

export function localDateTime(epochMs: number, timezone: string): LocalDateTime {
  const date = new Date(localAsUtc(epochMs, timezone)).toISOString().slice(0, 10);
  return { date, weekday: weekdayOf(date) };
}

export function weekdayOf(date: string): Weekday {
  return WEEKDAYS[(new Date(`${date}T00:00:00Z`).getUTCDay() + 6) % 7]!;
}

export function addDays(date: string, days: number): string {
  return new Date(Date.parse(`${date}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);
}

/** Every schedule check converts the same few times, and Intl is slow enough to matter on a Pi. */
const epochCache = new Map<string, number>();
const MAX_CACHED_EPOCHS = 5_000;

/**
 * The instant when local clocks read `minutes` past midnight on `date`. A time repeated when clocks
 * go back means its first occurrence; a time skipped when they go forward moves on by the same gap.
 */
export function localToEpoch(date: string, minutes: number, timezone: string): number {
  const key = `${date} ${minutes} ${timezone}`;
  let epochMs = epochCache.get(key);
  if (epochMs === undefined) {
    epochMs = convertLocalToEpoch(date, minutes, timezone);
    if (epochCache.size >= MAX_CACHED_EPOCHS) epochCache.clear();
    epochCache.set(key, epochMs);
  }
  return epochMs;
}

function convertLocalToEpoch(date: string, minutes: number, timezone: string): number {
  const wanted = Date.parse(`${date}T00:00:00Z`) + minutes * 60_000;
  const offsetAt = (epochMs: number) => localAsUtc(epochMs, timezone) - Math.floor(epochMs / 1000) * 1000;
  // Zones change offset at most once in any two days, so these are the only candidates.
  const before = wanted - offsetAt(wanted - DAY_MS);
  const after = wanted - offsetAt(wanted + DAY_MS);
  const matches = [before, after].filter((epochMs) => localAsUtc(epochMs, timezone) === wanted);
  return matches.length > 0 ? Math.min(...matches) : before;
}
