import { createProfileSchema, scheduleSchema, updateProfileSchema, type ChildProfile } from '@kidnet/shared';
import { describe, expect, it } from 'vitest';
import { draftOf, draftProblem, emptyDraft, tierForBirthYear, toCreate, toUpdate } from '../src/lib/profile-form.js';
import { dayMode, fromEndInput, scheduleProblem, toEndInput, withDayMode } from '../src/lib/schedule.js';

const YEAR = 2026;
const ada = { ...emptyDraft(), name: ' Ada ', pin: '1234' };

describe('schedule editing', () => {
  it('switches a day between any time, set hours and closed', () => {
    const hours = withDayMode({}, 'mon', 'hours');
    expect([dayMode(hours, 'mon'), dayMode(hours, 'tue')]).toEqual(['hours', 'any']);
    expect(scheduleSchema.safeParse(hours).success).toBe(true);
    expect(withDayMode(hours, 'mon', 'closed')).toEqual({ mon: [] });
    expect(withDayMode(hours, 'mon', 'any')).toEqual({});
  });

  it('finds windows the server would reject, and overlaps', () => {
    expect(scheduleProblem({ mon: [['07:00', '08:00'], ['15:00', '24:00']] })).toBeNull();
    expect(scheduleProblem({ mon: [['19:00', '07:00']] })).not.toBeNull();
    expect(scheduleProblem({ mon: [['', '']] })).not.toBeNull();
    expect(scheduleProblem({ mon: [['15:00', '19:00'], ['07:00', '15:30']] })).toMatch(/overlap/);
  });

  it('types midnight as 00:00 but stores the end of the day', () => {
    expect([fromEndInput('00:00'), fromEndInput('19:30'), toEndInput('24:00')]).toEqual(['24:00', '19:30', '00:00']);
  });
});

describe('profile form', () => {
  it('works out the tier from a plausible birth year', () => {
    const tiers = ['2021', '2018', '2010', '', '20', '2030', '1800'].map((text) => tierForBirthYear(text, YEAR));
    expect(tiers).toEqual([1, 2, 4, null, null, null, null]);
  });

  it('builds a profile the server accepts', () => {
    expect(draftProblem(ada, true, YEAR)).toBeNull();
    expect(createProfileSchema.parse(toCreate(ada))).toMatchObject({ name: 'Ada', ageTier: 2, birthYear: null });
  });

  it('explains what is missing', () => {
    expect(draftProblem({ ...ada, name: ' ' }, true, YEAR)).toMatch(/name/);
    expect(draftProblem({ ...ada, pin: '12' }, true, YEAR)).toMatch(/PIN/);
    expect(draftProblem({ ...ada, pin: '' }, false, YEAR)).toBeNull();
    expect(draftProblem({ ...ada, birthYear: '99' }, true, YEAR)).toMatch(/birth year/);
    expect(draftProblem({ ...ada, dailyQuotaWeekdayMinutes: 2000 }, true, YEAR)).toMatch(/1440/);
  });

  it('sends only what changed', () => {
    const profile = {
      ...toCreate(ada),
      id: 'ada',
      isPaused: false,
      bedtimeOverrideUntil: null,
      isArchived: false,
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    } as ChildProfile;
    const draft = draftOf(profile);
    expect(toUpdate(profile, draft)).toBeNull();
    const changes = toUpdate(profile, { ...draft, pin: '9999', schedule: { mon: [] } });
    expect(changes).toEqual({ pin: '9999', schedule: { mon: [] } });
    expect(updateProfileSchema.safeParse(changes).success).toBe(true);
  });
});
