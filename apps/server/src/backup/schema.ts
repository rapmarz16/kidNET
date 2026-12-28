import { createHash } from 'node:crypto';
import {
  DEVICE_APPROVAL_STATUSES,
  DEVICE_BINDING_MODES,
  OVERRIDE_DECISIONS,
  UNKNOWN_DEVICE_POLICIES,
  childProfileSchema,
  idSchema,
  slugSchema,
  timezoneSchema,
} from '@kidnet/shared';
import { z } from 'zod';

export const BACKUP_SCHEMA_VERSION = 1;

const time = z.iso.datetime();
const text = (max: number) => z.string().max(max);
/** Item ids differ between installations, so the slug is what a restore goes by. */
const contentRef = { contentId: idSchema, contentSlug: slugSchema };

/** Settings that describe the household. Setup, passcode and maintenance state stay out of backups. */
const systemConfigSchema = z.object({
  unknownDevicePolicy: z.enum(UNKNOWN_DEVICE_POLICIES),
  timezone: timezoneSchema,
  idleTimeoutSeconds: z.number().positive().max(86_400),
  ssid: text(64),
  /** Children who play without comparing scores. */
  cozyModeProfileIds: z.array(idSchema),
});

const profileSchema = childProfileSchema.extend({
  name: z.string().min(1).max(40),
  avatarKey: z.string().min(1).max(64),
  accentColor: z.string().regex(/^#[0-9a-f]{6}$/i),
  pinHintEmoji: text(16).nullable(),
  /** Only what is needed to check a PIN. Caregiver passcodes are never exported in any form. */
  pinHash: z.string().max(400).regex(/^scrypt\$\d+\$\d+\$\d+\$[0-9a-f]+\$[0-9a-f]+$/),
});

const deviceSchema = z.object({
  id: idSchema,
  macAddress: z.string().regex(/^(?:[0-9a-f]{2}:){5}[0-9a-f]{2}$/),
  nickname: text(200).nullable(),
  hostnameHint: text(255).nullable(),
  boundProfileId: idSchema.nullable(),
  bindingMode: z.enum(DEVICE_BINDING_MODES),
  approvalStatus: z.enum(DEVICE_APPROVAL_STATUSES),
  firstSeenAt: time,
  lastSeenAt: time,
});

const overrideSchema = z.object({
  profileId: idSchema,
  ...contentRef,
  decision: z.enum(OVERRIDE_DECISIONS),
  note: text(2_000).nullable(),
  updatedAt: time,
});

const favoriteSchema = z.object({ profileId: idSchema, ...contentRef, createdAt: time });

const fridgeItemSchema = z.object({
  id: idSchema,
  authorProfileId: idSchema.nullable(),
  kind: z.enum(['magnet_word', 'sticker', 'note', 'creation_pin']),
  payload: z.record(z.string(), z.unknown()),
  posX: z.number(),
  posY: z.number(),
  rotationDeg: z.number(),
  zIndex: z.int(),
  updatedAt: time,
});

const gazetteArticleSchema = z.object({
  id: idSchema,
  issueDate: z.string().regex(/^(?:\d{4}-\d{2}-\d{2}|evergreen)$/),
  category: z.enum(['fun_fact', 'trivia', 'riddle', 'featured_article', 'kid_submission']),
  title: text(500),
  bodyMd: text(50_000),
  answerMd: text(50_000).nullable(),
  minAge: z.int().min(0).max(18),
  authorLabel: text(200),
  authorProfileId: idSchema.nullable(),
  status: z.enum(['pending', 'published', 'archived']),
  createdAt: time,
});

const arcadeScoreSchema = z.object({
  id: idSchema,
  ...contentRef,
  profileId: idSchema,
  score: z.int(),
  meta: z.unknown(),
  achievedAt: time,
});

export const backupDataSchema = z.object({
  systemConfig: systemConfigSchema,
  profiles: z.array(profileSchema),
  devices: z.array(deviceSchema),
  contentOverrides: z.array(overrideSchema),
  favorites: z.array(favoriteSchema),
  fridgeItems: z.array(fridgeItemSchema),
  gazetteArticles: z.array(gazetteArticleSchema),
  arcadeScores: z.array(arcadeScoreSchema),
});
export type BackupData = z.output<typeof backupDataSchema>;

/** Checked first, because the checksum covers `data` exactly as it was written. */
export const backupEnvelopeSchema = z.object({
  schemaVersion: z.int(),
  exportedAt: time,
  kidnetDbSchemaVersion: z.int(),
  checksumSha256: z.string().regex(/^[0-9a-f]{64}$/),
  data: z.record(z.string(), z.unknown()),
});

export interface Backup {
  schemaVersion: typeof BACKUP_SCHEMA_VERSION;
  exportedAt: string;
  kidnetDbSchemaVersion: number;
  checksumSha256: string;
  data: BackupData;
}

/** JSON with every object's keys in the same order, whatever order they were written in. */
export function canonicalJson(value: unknown): string {
  return JSON.stringify(value, (_key, part: unknown) =>
    typeof part === 'object' && part !== null && !Array.isArray(part)
      ? Object.fromEntries(
          Object.entries(part).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)),
        )
      : part,
  );
}

export function checksumOf(data: unknown): string {
  return createHash('sha256').update(canonicalJson(data)).digest('hex');
}
