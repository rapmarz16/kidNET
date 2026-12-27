import { UNKNOWN_DEVICE_POLICIES } from '@kidnet/shared';
import type { Database } from 'better-sqlite3';
import { z } from 'zod';
import type { Clock } from '../clock.js';

const CONFIG_SCHEMAS = {
  setup_completed: z.boolean(),
  unknown_device_policy: z.enum(UNKNOWN_DEVICE_POLICIES),
  timezone: z.string().min(1),
  idle_timeout_seconds: z.number().positive(),
  ssid: z.string(),
  maintenance_until: z.string().nullable(),
  passcode_reset_required: z.boolean(),
} as const;

export type ConfigKey = keyof typeof CONFIG_SCHEMAS;
export type ConfigValue<K extends ConfigKey> = z.infer<(typeof CONFIG_SCHEMAS)[K]>;

/** Typed access to the `system_config` rows seeded by migration 0002. */
export class SystemConfig {
  readonly #select;
  readonly #upsert;

  constructor(
    db: Database,
    private readonly clock: Clock,
  ) {
    this.#select = db
      .prepare<[string], string>('SELECT value_json FROM system_config WHERE key = ?')
      .pluck();
    this.#upsert = db.prepare(
      `INSERT INTO system_config (key, value_json, updated_at) VALUES (?, ?, ?)
       ON CONFLICT (key) DO UPDATE SET value_json = excluded.value_json, updated_at = excluded.updated_at`,
    );
  }

  get<K extends ConfigKey>(key: K): ConfigValue<K> {
    const json = this.#select.get(key) as string | undefined;
    if (json === undefined) throw new Error(`system_config is missing "${key}"`);
    return CONFIG_SCHEMAS[key].parse(JSON.parse(json)) as ConfigValue<K>;
  }

  set<K extends ConfigKey>(key: K, value: ConfigValue<K>): void {
    this.#upsert.run(key, JSON.stringify(value), new Date(this.clock.now()).toISOString());
  }
}
