import { z } from 'zod';
import { CLOCK_MULTIPLIERS, SESSION_STATUSES, WIND_DOWN_LEVELS } from './constants.js';
import { clockSnapshotSchema } from './ws.js';

/** Desktop Dev Network Simulator contract. These routes exist only when KIDNET_DEV_SIM=1. */
export const SIM_MAC_HEADER = 'x-kidnet-sim-mac';
export const SIM_IP_HEADER = 'x-kidnet-sim-ip';

/** Accepts `AA-BB-...` or `aa:bb:...`; outputs the lowercase colon form used by `devices.mac_address`. */
export const macSchema = z
  .string()
  .trim()
  .regex(/^[0-9a-f]{2}([:-])(?:[0-9a-f]{2}\1){4}[0-9a-f]{2}$/i, 'must be a MAC address')
  .transform((mac) => mac.toLowerCase().replaceAll('-', ':'));

export const ipSchema = z.ipv4();

export const simDeviceSchema = z.object({
  mac: macSchema,
  ip: ipSchema,
  hostname: z.string(),
  label: z.string(),
});
export type SimDevice = z.infer<typeof simDeviceSchema>;

export const simQuotaStateSchema = z.object({
  /** Simulated remaining quota in seconds; `null` means unlimited. */
  remainingSeconds: z.number().nonnegative().nullable(),
  status: z.enum(SESSION_STATUSES),
  inCreateWing: z.boolean(),
  /** Active wind-down milestone, or `null` outside wind-down. */
  windDown: z.enum(WIND_DOWN_LEVELS).nullable(),
  /** Remaining Create Wing grace seconds when `windDown === 'grace_2m'`, otherwise `null`. */
  graceRemainingSeconds: z.number().nonnegative().nullable(),
});
export type SimQuotaState = z.infer<typeof simQuotaStateSchema>;

export const simSetQuotaSchema = z
  .object({
    remainingSeconds: z
      .number()
      .nonnegative()
      .max(24 * 60 * 60)
      .nullable()
      .optional(),
    status: z.enum(SESSION_STATUSES).optional(),
    inCreateWing: z.boolean().optional(),
    reset: z.literal(true).optional(),
  })
  .refine(
    (v) =>
      v.reset === true ||
      v.remainingSeconds !== undefined ||
      v.status !== undefined ||
      v.inCreateWing !== undefined,
    { message: 'at least one quota field or reset is required' },
  );
export type SimSetQuota = z.input<typeof simSetQuotaSchema>;

export const simStateSchema = z.object({
  clock: clockSnapshotSchema,
  activeMac: macSchema,
  devices: z.array(simDeviceSchema.extend({ acked: z.boolean() })),
  quota: simQuotaStateSchema,
});
export type SimState = z.infer<typeof simStateSchema>;

export const simSelectClientSchema = z.object({ mac: macSchema });

export const simAddDeviceSchema = z.object({
  mac: macSchema,
  /** Defaults to the next free address in the DHCP pool. */
  ip: ipSchema.optional(),
  // Restricted because it is written to a space-delimited lease file.
  hostname: z.string().regex(/^[A-Za-z0-9-]{1,63}$/, 'must be a valid hostname'),
  label: z.string().trim().min(1).max(60),
});
export type SimAddDevice = z.input<typeof simAddDeviceSchema>;

/** Resets one device, or every client when `mac` is omitted. */
export const simResetCapportSchema = z.object({ mac: macSchema.optional() });

const TEN_YEARS_MS = 10 * 366 * 24 * 60 * 60 * 1000;

export const simSetClockSchema = z
  .object({
    offsetMs: z.int().min(-TEN_YEARS_MS).max(TEN_YEARS_MS).optional(),
    multiplier: z.literal(CLOCK_MULTIPLIERS).optional(),
  })
  .refine((v) => v.offsetMs !== undefined || v.multiplier !== undefined, {
    message: 'offsetMs or multiplier is required',
  });
export type SimSetClock = z.input<typeof simSetClockSchema>;

export const simAdvanceClockSchema = z.object({
  seconds: z
    .number()
    .positive()
    .max(366 * 24 * 60 * 60),
});

export const USB_FILE_KINDS = ['kidpack', 'zim', 'swf', 'sb3', 'tic', 'wasm'] as const;
export type UsbFileKind = (typeof USB_FILE_KINDS)[number];

export const usbEntrySchema = z.object({
  name: z.string(),
  /** Forward-slash path relative to the USB root. */
  path: z.string(),
  type: z.enum(['file', 'directory']),
  sizeBytes: z.number().nonnegative(),
  /** `null` for directories and files KidNet does not import. */
  contentKind: z.enum(USB_FILE_KINDS).nullable(),
});
export type UsbEntry = z.infer<typeof usbEntrySchema>;

export const usbListingSchema = z.object({ path: z.string(), entries: z.array(usbEntrySchema) });
export type UsbListing = z.infer<typeof usbListingSchema>;
