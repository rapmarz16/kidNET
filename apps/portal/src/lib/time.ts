import type { ClockSnapshot } from '@kidnet/shared';

const MINUTE_MS = 60_000;
export const DRIFT_WARNING_MS = 2 * MINUTE_MS;

/** `1h 5m`, `12 min`, `1 min`. Rounds up, so a child is never told `0 min` with time left. */
export function formatMinutes(seconds: number): string {
  const total = Math.ceil(Math.max(0, seconds) / 60);
  const hours = Math.floor(total / 60);
  const minutes = total % 60;
  if (hours === 0) return `${minutes} min`;
  return minutes === 0 ? `${hours}h` : `${hours}h ${minutes}m`;
}

/** `2:05` */
export function formatCountdown(seconds: number): string {
  const whole = Math.max(0, Math.ceil(seconds));
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`;
}

/** Largest two units, e.g. `3d 4h` or `12m 5s`. */
export function formatUptime(seconds: number): string {
  const whole = Math.floor(Math.max(0, seconds));
  const parts = [
    [Math.floor(whole / 86_400), 'd'],
    [Math.floor(whole / 3600) % 24, 'h'],
    [Math.floor(whole / 60) % 60, 'm'],
    [whole % 60, 's'],
  ] as const;
  const first = parts.findIndex(([value]) => value > 0);
  if (first === -1) return '0s';
  return parts
    .slice(first, first + 2)
    .filter(([value]) => value > 0)
    .map(([value, unit]) => `${value}${unit}`)
    .join(' ');
}

/** Describes how far KidNet's clock is from this device, or `null` when they agree. */
export function describeDrift(driftMs: number): string | null {
  const size = Math.abs(driftMs);
  if (size < DRIFT_WARNING_MS) return null;
  const minutes = Math.round(size / MINUTE_MS);
  const amount =
    minutes < 60
      ? `${minutes} minutes`
      : minutes < 2880
        ? `${Math.round(minutes / 60)} hour${Math.round(minutes / 60) === 1 ? '' : 's'}`
        : `${Math.round(minutes / 1440)} days`;
  return `${amount} ${driftMs < 0 ? 'behind' : 'ahead of'} this device`;
}

/** KidNet's time now, given a snapshot and when this device received it. */
export function serverNow(clock: ClockSnapshot, receivedAt: number, now = Date.now()): number {
  return Date.parse(clock.clockIso) + (now - receivedAt) * clock.multiplier;
}

/** This device's IANA time zone, or `fallback` when the browser hides it. */
export function browserTimezone(fallback = 'UTC'): string {
  const zone = new Intl.DateTimeFormat().resolvedOptions().timeZone;
  return zone && zone !== 'Etc/Unknown' ? zone : fallback;
}

interface LocalParts {
  /** `YYYY-MM-DD` */
  date: string;
  /** `HH:MM` */
  time: string;
}

export function localParts(epochMs: number, timezone: string): LocalParts {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-US', {
      timeZone: timezone,
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    })
      .formatToParts(epochMs)
      .map((part) => [part.type, part.value]),
  );
  return { date: `${parts.year}-${parts.month}-${parts.day}`, time: `${parts.hour}:${parts.minute}` };
}

function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
}

export function formatTime(epochMs: number, timezone: string): string {
  return new Date(epochMs).toLocaleTimeString([], { timeZone: timezone, hour: 'numeric', minute: '2-digit' });
}

export function formatDateTime(iso: string, timezone: string): string {
  return new Date(iso).toLocaleString([], { timeZone: timezone, dateStyle: 'medium', timeStyle: 'short' });
}

/** `today at 3:30 PM`, `tomorrow at 7:00 AM` or `on Friday at 7:00 AM`, on KidNet's calendar. */
export function describeNextOpen(nextOpenAt: string, now: number, timezone: string): string {
  const at = Date.parse(nextOpenAt);
  const days = daysBetween(localParts(now, timezone).date, localParts(at, timezone).date);
  const day =
    days <= 0
      ? 'today'
      : days === 1
        ? 'tomorrow'
        : `on ${new Date(at).toLocaleDateString([], { timeZone: timezone, weekday: 'long' })}`;
  return `${day} at ${formatTime(at, timezone)}`;
}

/** The next moment after `now` when clocks in `timezone` show `time` (`HH:MM`). */
export function nextLocalTime(time: string, now: number, timezone: string): number {
  const wanted = Date.parse(`${localParts(now, timezone).date}T${time}:00Z`);
  for (const day of [0, 1, 2]) {
    const target = wanted + day * 86_400_000;
    // Guess with the zone's offset, then correct once in case daylight saving changed it.
    let guess = target;
    for (let i = 0; i < 2; i++) guess = target - offsetAt(guess, timezone);
    if (guess > now) return guess;
  }
  return now + 86_400_000;
}

function offsetAt(epochMs: number, timezone: string): number {
  const { date, time } = localParts(epochMs, timezone);
  return Date.parse(`${date}T${time}:00Z`) - Math.floor(epochMs / MINUTE_MS) * MINUTE_MS;
}
