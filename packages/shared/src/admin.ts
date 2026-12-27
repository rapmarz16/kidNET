import { z } from 'zod';
import {
  DEVICE_APPROVAL_STATUSES,
  DEVICE_BINDING_MODES,
  OVERRIDE_DECISIONS,
  UNKNOWN_DEVICE_POLICIES,
} from './constants.js';
import { childProfileSchema, idSchema } from './profiles.js';
import { clockTimeSchema, timezoneSchema } from './session.js';
import { clockSnapshotSchema } from './ws.js';

export const profileListSchema = z.object({ profiles: z.array(childProfileSchema) });
export type ProfileList = z.infer<typeof profileListSchema>;

export const bonusTimeSchema = z.object({ minutes: z.int().min(1).max(24 * 60) });

export const bedtimeOverrideSchema = z.object({
  untilIso: z.iso.datetime({ offset: true }).nullable(),
});

export const deviceSchema = z.object({
  id: idSchema,
  macAddress: z.string(),
  nickname: z.string().nullable(),
  hostnameHint: z.string().nullable(),
  lastIp: z.string().nullable(),
  boundProfileId: idSchema.nullable(),
  bindingMode: z.enum(DEVICE_BINDING_MODES),
  approvalStatus: z.enum(DEVICE_APPROVAL_STATUSES),
  pairingCode: z.string().nullable(),
  firstSeenAt: z.iso.datetime(),
  lastSeenAt: z.iso.datetime(),
});
export type Device = z.infer<typeof deviceSchema>;

export const deviceListSchema = z.object({
  devices: z.array(deviceSchema),
  unknownDevicePolicy: z.enum(UNKNOWN_DEVICE_POLICIES),
});
export type DeviceList = z.infer<typeof deviceListSchema>;

export const updateDeviceSchema = z.object({
  id: idSchema,
  nickname: z.string().trim().min(1).max(60).nullable().optional(),
  approvalStatus: z.enum(DEVICE_APPROVAL_STATUSES).optional(),
  /** `null` also sets `bindingMode` to `none`. */
  boundProfileId: idSchema.nullable().optional(),
  /** `none` also clears `boundProfileId`. */
  bindingMode: z.enum(DEVICE_BINDING_MODES).optional(),
});
export type UpdateDevice = z.input<typeof updateDeviceSchema>;

export const devicePolicySchema = z.object({ unknownDevicePolicy: z.enum(UNKNOWN_DEVICE_POLICIES) });

export const overrideKeySchema = z.object({ profileId: idSchema, contentId: idSchema });
export const setOverrideSchema = overrideKeySchema.extend({
  decision: z.enum(OVERRIDE_DECISIONS),
  note: z.string().trim().max(500).nullable().optional(),
});
export type SetOverride = z.input<typeof setOverrideSchema>;

export const clockSyncSchema = z.object({ isoTime: clockTimeSchema, timezone: timezoneSchema });
export type ClockSync = z.input<typeof clockSyncSchema>;

export const clockSyncResultSchema = z.object({
  clock: clockSnapshotSchema,
  timezone: z.string(),
  /** `false` when only the time zone changed, because this system has no way to set its clock. */
  applied: z.boolean(),
});
export type ClockSyncResult = z.infer<typeof clockSyncResultSchema>;

/** Newest first. Pass `nextBefore` back as `before` for the next page. */
export const auditQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(200).default(50),
  before: z.coerce.number().int().positive().optional(),
});

export const auditEntrySchema = z.object({
  id: z.int(),
  actorRole: z.enum(['system', 'caregiver', 'child']),
  actorId: z.string().nullable(),
  action: z.string(),
  targetType: z.string().nullable(),
  targetId: z.string().nullable(),
  detail: z.unknown(),
  createdAt: z.iso.datetime(),
});
export type AuditEntry = z.infer<typeof auditEntrySchema>;

export const auditPageSchema = z.object({
  entries: z.array(auditEntrySchema),
  nextBefore: z.int().nullable(),
});
export type AuditPage = z.infer<typeof auditPageSchema>;
