import { useState } from 'react';
import { adminApi } from '../api.js';
import { useSubmission, type HealthReading, type Loadable } from '../hooks.js';
import { browserTimezone } from '../lib/time.js';
import { SubmissionError } from './ui.js';

export interface ClockSyncProps {
  health: Loadable<HealthReading>;
  timezone: string;
  onSynced: () => void;
}

export function SyncClockButton({ health, timezone, onSynced }: ClockSyncProps) {
  const form = useSubmission();
  const [result, setResult] = useState<string | null>(null);

  const sync = () =>
    form.run(async () => {
      setResult(null);
      const { applied } = await adminApi.syncClock({
        isoTime: new Date().toISOString(),
        timezone: browserTimezone(timezone),
      });
      setResult(
        applied
          ? 'The clock is set.'
          : 'The time zone was saved, but this system has no way to set its clock.',
      );
      health.refresh();
      onSynced();
    });

  return (
    <div className="sync">
      <button type="button" className="primary" disabled={form.busy} onClick={() => void sync()}>
        Sync Clock to This Device
      </button>
      {result && <p role="status">{result}</p>}
      <SubmissionError form={form} />
    </div>
  );
}
