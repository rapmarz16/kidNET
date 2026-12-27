import { randomInt, randomUUID } from 'node:crypto';
import type { Device, DeviceApprovalStatus, UnknownDevicePolicy } from '@kidnet/shared';
import type { Database } from 'better-sqlite3';
import type { ClientIdentity } from '../capport/client-identity.js';
import type { Clock } from '../clock.js';
import { ApiError } from '../errors.js';
import type { SystemConfig } from './system-config.js';

/** Leaves out 0/O, 1/I/L and similar pairs that are easy to misread aloud. */
const PAIRING_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const PAIRING_CODE_LENGTH = 4;

interface DeviceRow {
  id: string;
  mac_address: string;
  nickname: string | null;
  hostname_hint: string | null;
  last_ip: string | null;
  bound_profile_id: string | null;
  binding_mode: Device['bindingMode'];
  approval_status: DeviceApprovalStatus;
  pairing_code: string | null;
  first_seen_at: string;
  last_seen_at: string;
}

function toDevice(row: DeviceRow): Device {
  return {
    id: row.id,
    macAddress: row.mac_address,
    nickname: row.nickname,
    hostnameHint: row.hostname_hint,
    lastIp: row.last_ip,
    boundProfileId: row.bound_profile_id,
    bindingMode: row.binding_mode,
    approvalStatus: row.approval_status,
    pairingCode: row.pairing_code,
    firstSeenAt: row.first_seen_at,
    lastSeenAt: row.last_seen_at,
  };
}

/**
 * Whether children may sign in here. `pending` only matters under the strict policy, where a
 * device that cannot be identified is also refused: it could never be approved.
 */
export function effectiveApproval(
  device: Device | null,
  policy: UnknownDevicePolicy,
): DeviceApprovalStatus {
  if (device && device.approvalStatus !== 'pending') return device.approvalStatus;
  return policy === 'approval_required' ? 'pending' : 'approved';
}

export type DeviceChanges = Pick<
  Device,
  'nickname' | 'approvalStatus' | 'boundProfileId' | 'bindingMode' | 'pairingCode'
>;

/** Registry of Wi-Fi devices, keyed by MAC address. */
export class DeviceStore {
  readonly #byMac;
  readonly #byId;

  constructor(
    private readonly db: Database,
    private readonly clock: Clock,
    private readonly systemConfig: SystemConfig,
  ) {
    this.#byMac = db.prepare<[string], DeviceRow>('SELECT * FROM devices WHERE mac_address = ?');
    this.#byId = db.prepare<[string], DeviceRow>('SELECT * FROM devices WHERE id = ?');
  }

  /** Records a visit, adding the device on first sight. Returns `null` when its MAC is unknown. */
  touch({ mac, ip, hostname }: ClientIdentity): Device | null {
    if (mac === null) return null;
    const now = new Date(this.clock.now()).toISOString();
    const strict = this.systemConfig.get('unknown_device_policy') === 'approval_required';
    this.db
      .prepare(
        `INSERT INTO devices (id, mac_address, hostname_hint, last_ip, approval_status, first_seen_at, last_seen_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT (mac_address) DO UPDATE SET
           last_ip = excluded.last_ip,
           last_seen_at = excluded.last_seen_at,
           hostname_hint = COALESCE(excluded.hostname_hint, hostname_hint)`,
      )
      .run(randomUUID(), mac, hostname ?? null, ip, strict ? 'pending' : 'approved', now, now);

    const device = toDevice(this.#byMac.get(mac)!);
    if (strict && device.approvalStatus === 'pending' && device.pairingCode === null) {
      device.pairingCode = this.#newPairingCode();
      this.db.prepare('UPDATE devices SET pairing_code = ? WHERE id = ?').run(device.pairingCode, device.id);
    }
    return device;
  }

  require(id: string): Device {
    const row = this.#byId.get(id);
    if (!row) throw new ApiError(404, 'device_not_found', 'No such device');
    return toDevice(row);
  }

  list(): Device[] {
    return this.db
      .prepare<[], DeviceRow>('SELECT * FROM devices ORDER BY last_seen_at DESC, rowid DESC')
      .all()
      .map(toDevice);
  }

  update(id: string, changes: DeviceChanges): Device {
    this.db
      .prepare(
        `UPDATE devices SET nickname = ?, approval_status = ?, bound_profile_id = ?, binding_mode = ?,
           pairing_code = ? WHERE id = ?`,
      )
      .run(
        changes.nickname,
        changes.approvalStatus,
        changes.boundProfileId,
        changes.bindingMode,
        changes.pairingCode,
        id,
      );
    return this.require(id);
  }

  #newPairingCode(): string {
    const taken = this.db.prepare('SELECT 1 FROM devices WHERE pairing_code = ?');
    for (;;) {
      const code = Array.from(
        { length: PAIRING_CODE_LENGTH },
        () => PAIRING_ALPHABET[randomInt(PAIRING_ALPHABET.length)],
      ).join('');
      if (!taken.get(code)) return code;
    }
  }
}
