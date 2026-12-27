import type { Schedule, Weekday } from '@kidnet/shared';

export type DayMode = 'any' | 'hours' | 'closed';
export type TimeWindow = [start: string, end: string];

const DEFAULT_WINDOW: TimeWindow = ['07:00', '19:30'];

export function dayMode(schedule: Schedule, day: Weekday): DayMode {
  const windows = schedule[day];
  if (windows === undefined) return 'any';
  return windows.length === 0 ? 'closed' : 'hours';
}

export function withDayMode(schedule: Schedule, day: Weekday, mode: DayMode): Schedule {
  const rest = { ...schedule };
  delete rest[day];
  if (mode === 'any') return rest;
  const current = schedule[day];
  return { ...rest, [day]: mode === 'closed' ? [] : current?.length ? current : [DEFAULT_WINDOW] };
}

/** Time inputs cannot show `24:00`, so an end of midnight is typed as `00:00`. */
export const toEndInput = (end: string): string => (end === '24:00' ? '00:00' : end);
export const fromEndInput = (value: string): string => (value === '00:00' ? '24:00' : value);

export function scheduleProblem(schedule: Schedule): string | null {
  for (const windows of Object.values(schedule)) {
    const sorted = [...(windows ?? [])].sort(([a], [b]) => a.localeCompare(b));
    for (const [index, [start, end]] of sorted.entries()) {
      if (!start || !end) return 'Fill in both times for every window.';
      if (start >= end) return 'Each window must end after it starts, on the same day.';
      const previous = sorted[index - 1];
      if (previous && previous[1] > start) return 'Two windows on the same day overlap.';
    }
  }
  return null;
}
