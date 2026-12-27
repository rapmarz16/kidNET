import { z } from 'zod';
import { WINGS } from './constants.js';
import { publicProfileSchema } from './profiles.js';
import { liveStatusSchema } from './session.js';

/** One child's card on the caregiver's Live Family Board. */
export const boardChildSchema = liveStatusSchema.extend({
  profile: publicProfileSchema,
  /** Signed in on at least one device. */
  isSignedIn: z.boolean(),
  currentWing: z.enum(WINGS).nullable(),
  currentItemId: z.string().nullable(),
  usedTodaySeconds: z.number().nonnegative(),
  bonusMinutesToday: z.int().nonnegative(),
});
export type BoardChild = z.infer<typeof boardChildSchema>;

export const familyBoardSchema = z.object({
  children: z.array(boardChildSchema),
  system: z.object({
    clockIso: z.iso.datetime(),
    timezone: z.string(),
    uptimeSeconds: z.number().nonnegative(),
  }),
});
export type FamilyBoard = z.infer<typeof familyBoardSchema>;
