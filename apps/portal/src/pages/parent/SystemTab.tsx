import type { AuditEntry } from '@kidnet/shared';
import { useCallback, useEffect, useRef, useState } from 'react';
import { adminApi, messageOf } from '../../api.js';
import { SyncClockButton } from '../../components/SyncClockButton.js';
import { ErrorText } from '../../components/ui.js';
import { WifiFields } from '../../components/WifiFields.js';
import { WifiQr } from '../../components/WifiQr.js';
import { useNow, type HealthReading, type Loadable } from '../../hooks.js';
import { auditLabel } from '../../lib/board.js';
import { describeDrift, formatDateTime, formatUptime } from '../../lib/time.js';
import { passphraseProblem, ssidProblem } from '../../lib/wifi.js';
import { BackupPanel, HardwarePanel } from './SystemPanels.js';

interface SystemTabProps {
  health: Loadable<HealthReading>;
  timezone: string;
  onSynced: () => void;
}

export function SystemTab({ health, timezone, onSynced }: SystemTabProps) {
  const now = useNow();
  const { data, error } = health;
  return (
    <>
      <h2>System Health</h2>
      <ErrorText>{error}</ErrorText>
      <section className="panel">
        <h3>Clock</h3>
        <dl>
          <dt>KidNet</dt>
          <dd>{data ? formatDateTime(new Date(now + data.driftMs).toISOString(), timezone) : 'Checking…'}</dd>
          <dt>This device</dt>
          <dd>{formatDateTime(new Date(now).toISOString(), timezone)}</dd>
          <dt>Difference</dt>
          <dd>{data ? (describeDrift(data.driftMs) ?? 'Less than 2 minutes') : 'Checking…'}</dd>
          <dt>Time zone</dt>
          <dd>{timezone}</dd>
        </dl>
        {/* With a large difference, the banner at the top already offers this button. */}
        {data && !describeDrift(data.driftMs) && (
          <SyncClockButton health={health} timezone={timezone} onSynced={onSynced} />
        )}
      </section>
      <section className="panel">
        <h3>Server</h3>
        <dl>
          <dt>Status</dt>
          <dd>{error ? 'Not reachable' : data ? 'Running' : 'Checking…'}</dd>
          {data && (
            <>
              <dt>Running for</dt>
              <dd>{formatUptime(data.uptimeSeconds)}</dd>
              <dt>Database version</dt>
              <dd>{data.schemaVersion}</dd>
              <dt>Power-loss protection (WAL)</dt>
              <dd>{data.walMode ? 'On' : 'Off'}</dd>
            </>
          )}
        </dl>
      </section>
      <HardwarePanel />
      <BackupPanel timezone={timezone} onRestored={onSynced} />
      <WifiCodeMaker />
      <AuditLog timezone={timezone} />
    </>
  );
}

function WifiCodeMaker() {
  const [wifi, setWifi] = useState({ ssid: '', passphrase: '' });
  const problem = ssidProblem(wifi.ssid) ?? passphraseProblem(wifi.passphrase);
  return (
    <details className="panel">
      <summary>Make a Wi-Fi join code</summary>
      <p>Enter your current KidNet Wi-Fi details. This makes a code to scan and does not change the network.</p>
      <WifiFields wifi={wifi} onChange={setWifi} />
      {wifi.ssid !== '' && <ErrorText>{problem}</ErrorText>}
      {problem === null && <WifiQr {...wifi} />}
    </details>
  );
}

function AuditLog({ timezone }: { timezone: string }) {
  const [entries, setEntries] = useState<AuditEntry[] | null>(null);
  const [nextBefore, setNextBefore] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const requestIdRef = useRef(0);
  const controllerRef = useRef<AbortController | null>(null);

  const load = useCallback((before?: number) => {
    controllerRef.current?.abort();
    const controller = new AbortController();
    controllerRef.current = controller;
    const requestId = ++requestIdRef.current;
    adminApi.audit(before, controller.signal).then(
      (page) => {
        if (requestId !== requestIdRef.current || controller.signal.aborted) return;
        setEntries((previous) => (before === undefined ? page.entries : [...(previous ?? []), ...page.entries]));
        setNextBefore(page.nextBefore);
        setError(null);
        setBusy(false);
      },
      (reason: unknown) => {
        if (requestId !== requestIdRef.current || controller.signal.aborted) return;
        setError(messageOf(reason));
        setBusy(false);
      },
    );
  }, []);
  useEffect(() => {
    load();
    return () => {
      requestIdRef.current += 1;
      controllerRef.current?.abort();
    };
  }, [load]);

  const reload = (before?: number) => {
    setBusy(true);
    load(before);
  };

  return (
    <section className="panel" aria-label="Audit log">
      <div className="section-head">
        <h3>Audit log</h3>
        <button type="button" disabled={busy} onClick={() => reload()}>
          Refresh
        </button>
      </div>
      <ErrorText>{error}</ErrorText>
      {entries?.length === 0 && <p>Nothing has been recorded yet.</p>}
      <ul className="audit">
        {entries?.map((entry) => (
          <li key={entry.id}>
            <strong>{auditLabel(entry.action)}</strong>
            <span className="hint">{formatDateTime(entry.createdAt, timezone)}</span>
            {entry.detail !== null && <span className="mono">{JSON.stringify(entry.detail)}</span>}
          </li>
        ))}
      </ul>
      {nextBefore !== null && (
        <button type="button" disabled={busy} onClick={() => reload(nextBefore)}>
          Show older
        </button>
      )}
    </section>
  );
}
