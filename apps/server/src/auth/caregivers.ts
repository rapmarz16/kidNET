import { randomUUID } from 'node:crypto';
import type { Database } from 'better-sqlite3';
import type { Clock } from '../clock.js';

export interface Caregiver {
  id: string;
  displayName: string;
  /** Empty after a physical reset, which no passcode can match. */
  passcodeHash: string;
}

/** v1 has one shared caregiver account, created by the setup wizard. */
export class CaregiverStore {
  constructor(
    private readonly db: Database,
    private readonly clock: Clock,
  ) {}

  get(): Caregiver | null {
    const row = this.db
      .prepare<[], Caregiver>(
        `SELECT id, display_name AS displayName, passcode_hash AS passcodeHash
         FROM caregivers ORDER BY created_at, rowid LIMIT 1`,
      )
      .get();
    return row ?? null;
  }

  create(displayName: string, passcodeHash: string): Caregiver {
    const id = randomUUID();
    const now = new Date(this.clock.now()).toISOString();
    this.db.prepare('INSERT INTO caregivers VALUES (?, ?, ?, ?, ?)').run(id, displayName, passcodeHash, now, now);
    return { id, displayName, passcodeHash };
  }

  setPasscodeHash(id: string, passcodeHash: string): void {
    this.db
      .prepare('UPDATE caregivers SET passcode_hash = ?, updated_at = ? WHERE id = ?')
      .run(passcodeHash, new Date(this.clock.now()).toISOString(), id);
  }

  /** Clears every passcode and signs every caregiver out. Nothing else is touched. */
  clearPasscodes(): void {
    this.db.prepare("DELETE FROM sessions WHERE role = 'caregiver'").run();
    this.db
      .prepare("UPDATE caregivers SET passcode_hash = '', updated_at = ?")
      .run(new Date(this.clock.now()).toISOString());
  }
}
