import type { AuditEntry, AuditPage } from '@kidnet/shared';
import type { Database } from 'better-sqlite3';
import type { Clock } from '../clock.js';

export interface AuditEvent {
  /** Omit for events raised by the appliance itself. */
  caregiverId?: string | null;
  action: string;
  target?: readonly [type: string, id: string];
  detail?: Record<string, unknown>;
}

interface AuditRow {
  id: number;
  actor_role: AuditEntry['actorRole'];
  actor_id: string | null;
  action: string;
  target_type: string | null;
  target_id: string | null;
  detail_json: string | null;
  created_at: string;
}

/** Append-only log of security events and caregiver actions. Never pass secrets in `detail`. */
export class AuditLog {
  readonly #insert;
  readonly #page;

  constructor(
    db: Database,
    private readonly clock: Clock,
  ) {
    this.#insert = db.prepare(
      `INSERT INTO audit_log (actor_role, actor_id, action, target_type, target_id, detail_json, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    );
    this.#page = db.prepare<[number, number], AuditRow>(
      'SELECT * FROM audit_log WHERE id < ? ORDER BY id DESC LIMIT ?',
    );
  }

  record({ caregiverId, action, target, detail }: AuditEvent): void {
    this.#insert.run(
      caregiverId ? 'caregiver' : 'system',
      caregiverId ?? null,
      action,
      target?.[0] ?? null,
      target?.[1] ?? null,
      detail ? JSON.stringify(detail) : null,
      new Date(this.clock.now()).toISOString(),
    );
  }

  page(limit: number, before: number = Number.MAX_SAFE_INTEGER): AuditPage {
    const rows = this.#page.all(before, limit + 1);
    const entries = rows.slice(0, limit).map((row): AuditEntry => ({
      id: row.id,
      actorRole: row.actor_role,
      actorId: row.actor_id,
      action: row.action,
      targetType: row.target_type,
      targetId: row.target_id,
      detail: row.detail_json === null ? null : JSON.parse(row.detail_json),
      createdAt: row.created_at,
    }));
    return { entries, nextBefore: rows.length > limit ? entries.at(-1)!.id : null };
  }
}
