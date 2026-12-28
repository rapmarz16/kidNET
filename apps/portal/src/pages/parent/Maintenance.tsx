import { useCallback, useState } from 'react';
import { adminApi, orWhenMissing } from '../../api.js';
import { Choice, ErrorText, SubmissionError } from '../../components/ui.js';
import { useLoadable, useNow, useRefreshWhileInUse, useSubmission } from '../../hooks.js';
import {
  MAINTENANCE_MINUTES,
  maintenanceSecondsLeft,
  type MaintenanceMinutes,
  type MaintenanceReading,
  type MaintenanceStatus,
} from '../../lib/phase6.js';
import { formatCountdown } from '../../lib/time.js';

const POLL_MS = 15_000;

export interface Maintenance {
  reading: MaintenanceReading | null;
  error: string | null;
  refresh: () => Promise<void>;
  /** Shows the answer to opening or closing the window at once. */
  update: (status: MaintenanceStatus) => void;
}

const load = async (signal?: AbortSignal): Promise<MaintenanceReading> => {
  const status = await orWhenMissing(adminApi.maintenance(signal), null);
  return { status, receivedAt: Date.now() };
};

export function useMaintenance(): Maintenance {
  const { data, error, refresh } = useLoadable(load);
  const [answer, setAnswer] = useState<MaintenanceReading | null>(null);
  useRefreshWhileInUse(refresh, POLL_MS, data?.status !== null);

  const update = useCallback(
    (status: MaintenanceStatus) => {
      setAnswer({ status, receivedAt: Date.now() });
      // Also cancels a poll that was already on its way with the older state.
      void refresh();
    },
    [refresh],
  );
  const reading = answer && (!data || answer.receivedAt > data.receivedAt) ? answer : data;
  return { reading, error, refresh, update };
}

/** Counts down on this device, so the window also ends here when KidNet cannot be reached. */
function useSecondsLeft({ reading }: Maintenance): number {
  return maintenanceSecondsLeft(reading, useNow(reading?.status?.active === true));
}

function CloseNow({ maintenance }: { maintenance: Maintenance }) {
  const form = useSubmission();
  return (
    <>
      <button
        type="button"
        className="primary"
        disabled={form.busy}
        onClick={() => void form.run(async () => maintenance.update(await adminApi.closeMaintenance()))}
      >
        Close Now
      </button>
      <SubmissionError form={form} />
    </>
  );
}

/** Stays on top of every dashboard tab while the window is open. */
export function MaintenanceBanner({ maintenance }: { maintenance: Maintenance }) {
  const secondsLeft = useSecondsLeft(maintenance);
  if (secondsLeft === 0) return null;
  return (
    <section className="drift maintenance-banner" aria-label="Maintenance window">
      <p>
        <strong role="status">Ethernet maintenance is open.</strong> It closes by itself in{' '}
        <span className="countdown">{formatCountdown(secondsLeft)}</span>. Kids’ Wi-Fi stays 100% air-gapped.
      </p>
      <CloseNow maintenance={maintenance} />
    </section>
  );
}

export function MaintenancePanel({ maintenance }: { maintenance: Maintenance }) {
  const { reading, error, refresh, update } = maintenance;
  const status = reading?.status;
  const secondsLeft = useSecondsLeft(maintenance);
  const [minutes, setMinutes] = useState<MaintenanceMinutes>(15);
  const form = useSubmission();

  return (
    <section className="panel" aria-label="Ethernet maintenance">
      <h3>Ethernet maintenance</h3>
      <p>
        Opens a short, timed window so KidNet itself can fetch updates over a network cable.{' '}
        <strong>Kids’ Wi-Fi stays 100% air-gapped</strong> the whole time.
      </p>
      <ErrorText>{error}</ErrorText>
      {reading && !status && <p className="hint">This needs a newer KidNet server.</p>}
      {status && (
        <>
          <dl>
            <dt>Window</dt>
            <dd>
              {secondsLeft > 0 ? (
                <>
                  Open, <span className="countdown">{formatCountdown(secondsLeft)}</span> left
                </>
              ) : (
                'Closed'
              )}
            </dd>
            <dt>Network cable</dt>
            <dd>
              {status.ethLinkUp === null ? 'Unknown' : status.ethLinkUp ? 'Connected' : 'Not connected'} (
              <span className="mono">{status.ethInterface}</span>)
            </dd>
          </dl>
          {secondsLeft > 0 ? (
            <div className="row">
              <CloseNow maintenance={maintenance} />
            </div>
          ) : (
            <>
              {status.ethLinkUp === false && (
                <p className="hint">
                  Connect KidNet to your router with a network cable first. The window closes when it is unplugged.
                </p>
              )}
              <Choice
                label="How long"
                value={minutes}
                onChange={setMinutes}
                options={MAINTENANCE_MINUTES.map((value) => ({ value, label: `${value} min` }))}
              />
              <div className="row">
                <button
                  type="button"
                  className="primary"
                  disabled={form.busy}
                  onClick={() => void form.run(async () => update(await adminApi.openMaintenance(minutes)))}
                >
                  Open Maintenance Window
                </button>
                <button type="button" onClick={() => void refresh()}>
                  Check again
                </button>
              </div>
              <SubmissionError form={form} />
            </>
          )}
        </>
      )}
    </section>
  );
}
