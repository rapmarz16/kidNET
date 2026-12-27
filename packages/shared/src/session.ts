import { z } from 'zod';
import {
  ACCESS_LEVELS,
  DEVICE_APPROVAL_STATUSES,
  DEVICE_BINDING_MODES,
  PARENT_PASSCODE_MIN_LENGTH,
  SESSION_STATUSES,
  UNKNOWN_DEVICE_POLICIES,
  WIND_DOWN_LEVELS,
  WINGS,
} from './constants.js';
import {
  createProfileSchema,
  enabledWingsSchema,
  idSchema,
  kidPinSchema,
  publicProfileSchema,
} from './profiles.js';

function isIanaTimezone(value: string): boolean {
  // Intl also accepts raw offsets such as "+05:00", which carry no daylight-saving rules.
  if (!/^[A-Za-z]/.test(value)) return false;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: value });
    return true;
  } catch {
    return false;
  }
}

export const timezoneSchema = z.string().max(64).refine(isIanaTimezone, 'must be an IANA time zone');

const EARLIEST_CLOCK_MS = Date.UTC(2024, 0, 1);
const LATEST_CLOCK_MS = Date.UTC(2100, 0, 1);

/** A wall-clock time that a real device could plausibly report. */
export const clockTimeSchema = z.iso.datetime({ offset: true }).refine((iso) => {
  const time = Date.parse(iso);
  return time >= EARLIEST_CLOCK_MS && time < LATEST_CLOCK_MS;
}, 'must be between 2024 and 2100');

/** UTF-8 length, without needing the DOM's or Node's `TextEncoder`. */
function utf8Length(text: string): number {
  let bytes = 0;
  for (const char of text) {
    const code = char.codePointAt(0)!;
    bytes += code < 0x80 ? 1 : code < 0x800 ? 2 : code < 0x10000 ? 3 : 4;
  }
  return bytes;
}

export const passcodeSchema = z.string().min(PARENT_PASSCODE_MIN_LENGTH).max(128);

// --- Live quota and schedule state -----------------------------------------

/** Seconds left; `null` means unlimited. */
export const remainingSecondsSchema = z.number().nonnegative().nullable();
export const wingRemainingSchema = z.partialRecord(z.enum(WINGS), remainingSecondsSchema);

export const scheduleStateSchema = z.object({
  isOpen: z.boolean(),
  /** What keeps it open: no limits today, an allowed window, or a caregiver's bedtime override. */
  source: z.enum(['schedule', 'override']).nullable(),
  /** End of the current opening, or `null` when closed or open for the next week. */
  closesAt: z.iso.datetime().nullable(),
  /** Next opening, or `null` when open now or closed for the next week. */
  nextOpenAt: z.iso.datetime().nullable(),
});
export type ScheduleState = z.infer<typeof scheduleStateSchema>;

export const liveStatusSchema = z.object({
  status: z.enum(SESSION_STATUSES),
  remainingTotalSeconds: remainingSecondsSchema,
  /** Each wing's own cap, before the daily total is applied. */
  wingRemaining: wingRemainingSchema,
  scheduleState: scheduleStateSchema,
  isPaused: z.boolean(),
  isIdle: z.boolean(),
  windDown: z.enum(WIND_DOWN_LEVELS).nullable(),
  /** End of the Create Wing save grace, or `null` outside it. */
  graceEndsAt: z.iso.datetime().nullable(),
});
export type LiveStatus = z.infer<typeof liveStatusSchema>;

export const childSessionSchema = liveStatusSchema.extend({
  profile: publicProfileSchema.extend({
    accessLevel: z.enum(ACCESS_LEVELS),
    enabledWings: enabledWingsSchema,
  }),
  accessibility: z.object({
    dyslexiaFont: z.boolean(),
    hideTimerDigits: z.boolean(),
    chimesEnabled: z.boolean(),
  }),
});
export type ChildSession = z.infer<typeof childSessionSchema>;

// --- Bootstrap, setup and sign-in ------------------------------------------

export const bootstrapSchema = z.object({
  setupCompleted: z.boolean(),
  passcodeResetRequired: z.boolean(),
  /** `null` when the device's MAC address is not known. */
  device: z
    .object({
      id: idSchema,
      nickname: z.string().nullable(),
      approvalStatus: z.enum(DEVICE_APPROVAL_STATUSES),
      bindingMode: z.enum(DEVICE_BINDING_MODES),
    })
    .nullable(),
  boundProfile: publicProfileSchema.nullable(),
  /** Limited to the bound child on bound devices, and empty while a device may not sign in. */
  profilesPublic: z.array(publicProfileSchema),
  unknownDevicePolicy: z.enum(UNKNOWN_DEVICE_POLICIES),
  pairingCode: z.string().nullable(),
  timezone: z.string(),
});
export type Bootstrap = z.infer<typeof bootstrapSchema>;

export const setupCompleteSchema = z.object({
  passcode: passcodeSchema,
  caregiverName: z.string().trim().min(1).max(40).default('Parent'),
  ssid: z
    .string()
    .min(1)
    .refine((ssid) => utf8Length(ssid) <= 32, 'must be at most 32 bytes'),
  timezone: timezoneSchema,
  /** The setup device's current time. Omit to leave the clock alone. */
  isoTime: clockTimeSchema.optional(),
  profiles: z.array(createProfileSchema).max(20).default([]),
});
export type SetupComplete = z.input<typeof setupCompleteSchema>;

/** `profileId` may be omitted on a bound device, and `pin` on an `auto_login` device. */
export const kidLoginSchema = z.object({
  profileId: idSchema.optional(),
  pin: kidPinSchema.optional(),
});
export type KidLogin = z.input<typeof kidLoginSchema>;

/** Length is not checked, so a short guess counts as a failed attempt. */
export const parentLoginSchema = z.object({ passcode: z.string().min(1).max(128) });
export const resetPasscodeSchema = z.object({ passcode: passcodeSchema });

export const caregiverSessionSchema = z.object({
  ok: z.literal(true),
  caregiver: z.object({ id: idSchema, displayName: z.string() }),
  expiresAt: z.iso.datetime(),
});
export type CaregiverSession = z.infer<typeof caregiverSessionSchema>;

export const setupResultSchema = caregiverSessionSchema.extend({
  profiles: z.array(publicProfileSchema),
  /** `false` when no time was sent, or this system has no way to set its clock. */
  clockApplied: z.boolean(),
});
export type SetupResult = z.infer<typeof setupResultSchema>;
