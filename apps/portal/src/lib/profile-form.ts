import {
  AGE_TIER_DEFAULTS,
  KID_PIN_LENGTH,
  WINGS,
  ageTierForAge,
  type AccessLevel,
  type AgeTier,
  type ChildProfile,
  type CreateProfile,
  type Schedule,
  type UpdateProfile,
  type Wing,
  type WingQuotas,
} from '@kidnet/shared';
import { AVATARS } from './avatars.js';
import { scheduleProblem } from './schedule.js';

/** A child's rules as edited in a form. `birthYear` and `pin` are text because they are typed. */
export interface ProfileDraft {
  name: string;
  avatarKey: string;
  accentColor: string;
  birthYear: string;
  ageTier: AgeTier;
  pin: string;
  pinHintEmoji: string | null;
  accessLevel: AccessLevel;
  enabledWings: Wing[];
  dailyQuotaWeekdayMinutes: number;
  dailyQuotaWeekendMinutes: number;
  wingQuotas: WingQuotas;
  schedule: Schedule;
  dyslexiaFont: boolean;
  hideTimerDigits: boolean;
  chimesEnabled: boolean;
}

export function tierRules(tier: AgeTier) {
  const { accessLevel, enabledWings, weekdayMinutes, weekendMinutes } = AGE_TIER_DEFAULTS[tier];
  return {
    accessLevel,
    enabledWings: [...enabledWings],
    dailyQuotaWeekdayMinutes: weekdayMinutes,
    dailyQuotaWeekendMinutes: weekendMinutes,
  };
}

export function emptyDraft(index = 0): ProfileDraft {
  const avatar = AVATARS[index % AVATARS.length]!;
  return {
    name: '',
    avatarKey: avatar.key,
    accentColor: avatar.color,
    birthYear: '',
    ageTier: 2,
    pin: '',
    pinHintEmoji: null,
    ...tierRules(2),
    wingQuotas: {},
    schedule: {},
    dyslexiaFont: false,
    hideTimerDigits: false,
    chimesEnabled: true,
  };
}

export function draftOf(profile: ChildProfile): ProfileDraft {
  return {
    name: profile.name,
    avatarKey: profile.avatarKey,
    accentColor: profile.accentColor,
    birthYear: profile.birthYear === null ? '' : String(profile.birthYear),
    ageTier: profile.ageTier,
    pin: '',
    pinHintEmoji: profile.pinHintEmoji,
    accessLevel: profile.accessLevel,
    enabledWings: profile.enabledWings,
    dailyQuotaWeekdayMinutes: profile.dailyQuotaWeekdayMinutes,
    dailyQuotaWeekendMinutes: profile.dailyQuotaWeekendMinutes,
    wingQuotas: profile.wingQuotas,
    schedule: profile.schedule,
    dyslexiaFont: profile.dyslexiaFont,
    hideTimerDigits: profile.hideTimerDigits,
    chimesEnabled: profile.chimesEnabled,
  };
}

/** The tier for a typed birth year, or `null` until it is a plausible one. */
export function tierForBirthYear(text: string, currentYear: number): AgeTier | null {
  const year = parseYear(text);
  return year === null || year > currentYear || year < currentYear - 120
    ? null
    : ageTierForAge(currentYear - year);
}

function parseYear(text: string): number | null {
  return /^\d{4}$/.test(text.trim()) ? Number(text) : null;
}

export function pinProblem(pin: string): string | null {
  return new RegExp(`^[0-9]{${KID_PIN_LENGTH}}$`).test(pin) ? null : `A PIN is ${KID_PIN_LENGTH} numbers.`;
}

export function draftProblem(draft: ProfileDraft, isNew: boolean, currentYear: number): string | null {
  if (draft.name.trim() === '') return 'Give this explorer a name.';
  if (draft.name.trim().length > 40) return 'That name is too long.';
  if (draft.birthYear !== '' && tierForBirthYear(draft.birthYear, currentYear) === null) {
    return 'Check the birth year, or leave it empty and pick an age group.';
  }
  if (isNew || draft.pin !== '') {
    const problem = pinProblem(draft.pin);
    if (problem) return problem;
  }
  const minutes = [
    draft.dailyQuotaWeekdayMinutes,
    draft.dailyQuotaWeekendMinutes,
    ...WINGS.map((wing) => draft.wingQuotas[wing]?.minutes ?? 0),
  ];
  if (minutes.some((value) => !Number.isInteger(value) || value < 0 || value > 1440)) {
    return 'Daily minutes must be whole numbers from 0 to 1440.';
  }
  return scheduleProblem(draft.schedule);
}

export function toCreate(draft: ProfileDraft): CreateProfile {
  return { ...draft, name: draft.name.trim(), birthYear: parseYear(draft.birthYear) };
}

/** Only what changed, so the audit log names the right fields. `null` when nothing did. */
export function toUpdate(profile: ChildProfile, draft: ProfileDraft): UpdateProfile | null {
  const before = toCreate(draftOf(profile));
  const changes = Object.fromEntries(
    Object.entries(toCreate(draft)).filter(
      ([key, value]) => JSON.stringify(value) !== JSON.stringify(before[key as keyof CreateProfile]),
    ),
  );
  return Object.keys(changes).length === 0 ? null : changes;
}
