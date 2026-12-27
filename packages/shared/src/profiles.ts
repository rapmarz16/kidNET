import { z } from 'zod';
import { ACCESS_LEVELS, AGE_TIERS, KID_PIN_LENGTH, WEEKDAYS, WINGS } from './constants.js';

const MINUTES_PER_DAY = 24 * 60;

export const idSchema = z.string().min(1).max(128);

export const kidPinSchema = z
  .string()
  .regex(new RegExp(`^[0-9]{${KID_PIN_LENGTH}}$`), `must be ${KID_PIN_LENGTH} digits`);

/** `HH:MM` in 24-hour local time. `24:00` is allowed so that a window can end at midnight. */
export const localTimeSchema = z
  .string()
  .regex(/^(?:(?:[01]\d|2[0-3]):[0-5]\d|24:00)$/, 'must be HH:MM (24-hour)');

export const scheduleWindowSchema = z
  .tuple([localTimeSchema, localTimeSchema])
  // Fixed-width times compare correctly as text.
  .refine(([start, end]) => start < end, 'window must end after it starts, on the same day');

/** Allowed hours. A missing day has no limits; an empty list closes that day completely. */
export const scheduleSchema = z.partialRecord(z.enum(WEEKDAYS), z.array(scheduleWindowSchema).max(12));
export type Schedule = z.infer<typeof scheduleSchema>;

const quotaMinutes = z.int().min(0).max(MINUTES_PER_DAY);

/** `minutes: 0` means the wing has no cap of its own. */
export const wingQuotaSchema = z.object({
  minutes: quotaMinutes,
  exemptFromTotal: z.boolean().default(false),
});
export type WingQuota = z.infer<typeof wingQuotaSchema>;

export const wingQuotasSchema = z.partialRecord(z.enum(WINGS), wingQuotaSchema);
export type WingQuotas = z.infer<typeof wingQuotasSchema>;

export const enabledWingsSchema = z
  .array(z.enum(WINGS))
  .refine((wings) => new Set(wings).size === wings.length, 'must not contain duplicates');

/** What the "Who's Exploring?" picker may show before anyone signs in. */
export const publicProfileSchema = z.object({
  id: idSchema,
  name: z.string(),
  avatarKey: z.string(),
  accentColor: z.string(),
  ageTier: z.literal(AGE_TIERS),
  pinHintEmoji: z.string().nullable(),
});
export type PublicProfile = z.infer<typeof publicProfileSchema>;

/** Every field a caregiver can see. The PIN hash is never included. */
export const childProfileSchema = publicProfileSchema.extend({
  birthYear: z.int().nullable(),
  accessLevel: z.enum(ACCESS_LEVELS),
  dyslexiaFont: z.boolean(),
  hideTimerDigits: z.boolean(),
  chimesEnabled: z.boolean(),
  enabledWings: enabledWingsSchema,
  /** `0` means unlimited. */
  dailyQuotaWeekdayMinutes: quotaMinutes,
  dailyQuotaWeekendMinutes: quotaMinutes,
  wingQuotas: wingQuotasSchema,
  schedule: scheduleSchema,
  isPaused: z.boolean(),
  bedtimeOverrideUntil: z.iso.datetime().nullable(),
  isArchived: z.boolean(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});
export type ChildProfile = z.infer<typeof childProfileSchema>;

const editableProfileFields = {
  name: z.string().trim().min(1).max(40),
  avatarKey: z.string().trim().min(1).max(64),
  accentColor: z.string().regex(/^#[0-9a-f]{6}$/i, 'must be a #rrggbb colour'),
  birthYear: z.int().min(1900).max(2200).nullable(),
  ageTier: z.literal(AGE_TIERS),
  accessLevel: z.enum(ACCESS_LEVELS),
  pin: kidPinSchema,
  pinHintEmoji: z.string().min(1).max(16).nullable(),
  dyslexiaFont: z.boolean(),
  hideTimerDigits: z.boolean(),
  chimesEnabled: z.boolean(),
  enabledWings: enabledWingsSchema,
  dailyQuotaWeekdayMinutes: quotaMinutes,
  dailyQuotaWeekendMinutes: quotaMinutes,
  wingQuotas: wingQuotasSchema,
  schedule: scheduleSchema,
};

/** Omitted rules come from the age tier, which is worked out from `birthYear` when not given. */
export const createProfileSchema = z
  .object(editableProfileFields)
  .partial()
  .required({ name: true, avatarKey: true, pin: true })
  .refine((profile) => profile.ageTier !== undefined || profile.birthYear != null, {
    path: ['ageTier'],
    message: 'ageTier or birthYear is required',
  });
export type CreateProfile = z.input<typeof createProfileSchema>;
export type NewProfile = z.output<typeof createProfileSchema>;

/** Only the given fields change. Sending `pin` resets the child's PIN. */
export const updateProfileSchema = z
  .object(editableProfileFields)
  .partial()
  .refine((changes) => Object.values(changes).some((value) => value !== undefined), {
    message: 'at least one field is required',
  });
export type UpdateProfile = z.input<typeof updateProfileSchema>;
export type ProfileChanges = z.output<typeof updateProfileSchema>;
