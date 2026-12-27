import { z } from 'zod';

/** RFC 8908 Captive Portal API document. */
export const capportSchema = z.object({
  captive: z.boolean(),
  'user-portal-url': z.url().optional(),
  'venue-info-url': z.url().optional(),
});
export type CapportStatus = z.infer<typeof capportSchema>;

/** RFC 8908 §8.1 media type. */
export const CAPPORT_MEDIA_TYPE = 'application/captive+json';

export const capportAckSchema = z.object({ ok: z.literal(true), redirect: z.url() });
export type CapportAck = z.infer<typeof capportAckSchema>;

export const apiErrorSchema = z.object({
  error: z.object({ code: z.string().min(1), message: z.string() }),
});
export type ApiErrorBody = z.infer<typeof apiErrorSchema>;

export const healthSchema = z.object({
  status: z.literal('ok'),
  uptimeSeconds: z.number().nonnegative(),
  /** Appliance clock, including any simulator offset. */
  clockIso: z.iso.datetime(),
  /** Untouched host clock. */
  realClockIso: z.iso.datetime(),
  clockOffsetMs: z.number(),
  clockMultiplier: z.number(),
  walMode: z.boolean(),
  devSimEnabled: z.boolean(),
  schemaVersion: z.int().nonnegative(),
});
export type Health = z.infer<typeof healthSchema>;
